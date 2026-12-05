import { expect, mock, test } from 'claude-code/testing'

const OPTIONS = { relayUrl: 'http://relay.test:7777/', name: 'alice', key: 'k' }

const POLL = {
  messages: [],
  peers: [
    { name: 'alice', online: true, lastSeen: 0, activity: 'idle', leader: true },
    { name: 'bob', online: true, lastSeen: 0, activity: 'working', leader: false },
  ],
  tasks: [{ id: 3, title: 'Write login tests', note: '', status: 'open', owner: null, assignee: 'bob', by: 'alice', at: 0 }],
  leader: 'alice',
  shared: [],
  cursor: 7,
}

function fakeRelay(on: any, seen: { url: string; init: any }[] = []) {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  on('http.fetch', async (_$: unknown, e: any) => {
    seen.push({ url: e.url, init: e.init })
    const body = e.url.includes('raw.githubusercontent.com')
      ? { version: LATEST }
      : e.url.includes('/send')
      ? { id: 7, from: 'alice', to: 'bob', kind: 'request', text: 'review auth', at: 0 }
      : e.url.includes('/leader')
        ? { leader: JSON.parse(e.init.body).name || null }
        : POLL
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  return seen
}

let LATEST = '0.3.0'

const PANE = { component: 'Pane', requestId: 'crew', props: { bodyColumns: 80 }, viewport: { columns: 100, rows: 40 } } as any

test('crew_send posts to the relay with the crew headers', { options: OPTIONS }, async ($, on) => {
  const seen = fakeRelay(on)

  const ran: any = await $.tool.call({ tool: 'mcp__crew__crew_send', text: 'review auth', to: 'bob', kind: 'request' } as any)

  expect(ran.result).toBe('Sent #7 to bob.')
  const send = seen.find(s => s.url === 'http://relay.test:7777/send')
  expect(send?.init.headers['X-Crew-Name']).toBe('alice')
  expect(JSON.parse(send?.init.body).kind).toBe('request')
})

test('a relay error reaches the model as a denial with the reason', { options: OPTIONS }, async ($, on) => {
  on('http.fetch', async () => ({ value: { status: 401, ok: false, headers: {}, text: '{"error":"bad key"}' } }))

  const ran: any = await $.tool.call({ tool: 'mcp__crew__crew_send', text: 'hi' } as any)

  expect(String(ran.text ?? ran.deny)).toContain('relay 401: bad key')
})

test('the leader gets leader instructions in the system prompt', { options: OPTIONS }, async ($, on) => {
  fakeRelay(on)
  on('prompt.compose', async () => ({ sections: [{ id: 'intro', text: 'x', scope: 'shared' }] }) as any)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)

  const composed: any = await $.prompt.compose({ model: 'claude-opus-5-5', promptModel: 'claude-opus-5-5', surfaces: ['desktop'], tools: [], outputStyle: null, traits: [] } as any)

  const role = composed.sections.find((s: any) => s.id === 'crew:role')
  expect(role.text).toContain('You are the crew LEADER')
  expect(role.text).toContain("don't loop on crew_wait") // waiting on a teammate shouldn't burn tokens
  expect(role.text).toContain('crew:kickoff') // a new project starts with the kickoff skill
  expect(role.text).toContain('edit only what your task owns')
})

test('the pane draws leader, crew, tasks and settings on terminal and desktop', { options: OPTIONS }, async ($, on) => {
  fakeRelay(on)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'crew', surface, ...PANE })
    expect(await ui.find({ key: 'say' })).toBeDefined() // Chat is the tab /crew opens on
    await ui.press({ key: 'tab-crew' })
    expect(await ui.find({ key: 'leader' })).toBeDefined()
    expect(await ui.find({ text: /bob.*working/ } as any)).toBeDefined()
    await ui.press({ key: 'tab-tasks' })
    expect(await ui.find({ text: /for bob/ } as any)).toBeDefined()
    expect(await ui.find({ key: 'leader' })).toBeUndefined() // one tab at a time
    expect(await ui.find({ key: 'opt-relayUrl' })).toBeUndefined()
    await ui.press({ key: 'settings' })
    expect(await ui.find({ key: 'opt-relayUrl' })).toBeDefined()
    expect(await ui.find({ key: 'opt-autoRun' })).toBeDefined()
    await ui.press({ key: 'settings' })
    expect(await ui.find({ text: /for bob/ } as any)).toBeDefined() // closing Settings goes back to the tab you were on
    await ui.press({ key: 'tab-chat' }) // /crew reopens on the last tab, so leave it where the next surface starts
    await ui.unmount()
  }
})

test('picking a leader in the pane tells the relay', { options: OPTIONS }, async ($, on) => {
  const seen = fakeRelay(on)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)

  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-crew' })
  await ui.select({ key: 'leader', value: 'bob' })
  await ui.press({ key: 'leader-yes' }) // leader changes ask first
  await ui.unmount()

  const call = seen.find(s => s.url.endsWith('/leader'))
  expect(JSON.parse(call?.init.body).name).toBe('bob')
})

test('without settings the pane opens on the settings block', async ($, on) => {
  fakeRelay(on)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  expect(await ui.find({ key: 'setup-name' })).toBeDefined() // the guided setup starts with your name
  expect(await ui.find({ key: 'leader' })).toBeUndefined()
  await ui.unmount()
})

test('a newer version on GitHub shows the update banner, the current one does not', { options: OPTIONS }, async ($, on) => {
  fakeRelay(on)
  LATEST = '0.3.0'
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'crew', surface, ...PANE })
    expect(await ui.find({ key: 'update' })).toBeUndefined()
    await ui.unmount()
  }
})

test('the update check toasts and the pane offers the commands', { options: OPTIONS }, async ($, on) => {
  fakeRelay(on)
  LATEST = '9.9.9'
  const toasts: string[] = []
  on('ui.toast', async (_$: unknown, e: any) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  mock.clock(on)
  on('tool.register', async () => ({ value: undefined }) as any)
  on('command.register', async () => ({ value: undefined }) as any)
  on('session.start', async (_$: unknown, e: any) => e)
  await $.session.start({ source: 'startup', cwd: '/tmp' } as any)
  // the update check runs in the background; let it land
  await new Promise(r => setTimeout(r, 100))
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  expect(await ui.find({ key: 'update' })).toBeDefined()
  await ui.unmount()
  expect(toasts.some(t => t.includes('9.9.9'))).toBe(true)
  LATEST = '0.3.0'
})

test('hitting the usage limit tells the crew, and a good answer later says we are back', { options: OPTIONS }, async ($, on) => {
  const seen = fakeRelay(on)
  on('classic.StopFailure', async () => ({}) as any)
  on('turn.complete', async () => ({ text: '' }) as any)

  await $.classic.StopFailure({ error: 'rate_limit' } as any)
  await $.classic.StopFailure({ error: 'rate_limit' } as any)
  await $.turn.complete({ reason: 'answer', text: 'done' } as any)

  const sends = seen.filter(s => s.url.endsWith('/send')).map(s => JSON.parse(s.init.body))
  expect(sends.map(b => b.kind)).toEqual(['out', 'back'])
  expect(sends[0].text).toContain('ran out of tokens')
  const polls = seen.filter(s => s.url.includes('/send'))
  expect(polls[0].init.headers['X-Crew-Activity']).toBe('out')
})

test('a teammate running out reaches the conversation with the pookie line', { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  const session = mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  const toasts: string[] = []
  on('ui.toast', async (_$: unknown, e: any) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('http.fetch', async (_$: unknown, e: any) => ({
    value: {
      status: 200,
      ok: true,
      headers: {},
      text: JSON.stringify({
        ...POLL,
        leader: 'carol',
        messages: [{ id: 2, from: 'bob', to: 'all', kind: 'out', text: 'bob ran out of tokens. Their limit resets in about 1h 5m.', at: 0 }],
        cursor: 2,
      }),
    },
  }))

  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)

  const rows = session.appended().map(r => JSON.stringify(r.message.content))
  expect(rows.some(r => r.includes('Oh no our pookie has no more tokens!'))).toBe(true)
  expect(toasts.some(t => t.includes('bob has no more tokens'))).toBe(true)
})

const settle = (ms = 60) => new Promise(r => setTimeout(r, ms))

test('a new prompt makes this Clawd cheer', { options: OPTIONS }, async ($, on) => {
  const seen = fakeRelay(on)
  on('prompt.submit', async (_$: unknown, e: any) => e)
  await $.prompt.submit({ text: 'build the thing' } as any)
  await settle()
  expect(seen[seen.length - 1].init.headers['X-Crew-Activity']).toBe('cheer')
})

test('subagents show up as mini Clawds, and a finished turn dances', { options: OPTIONS }, async ($, on) => {
  const seen = fakeRelay(on)
  on('turn.start', async (_$: unknown, e: any) => ({ turnId: e.turnId ?? 't1' }) as any)
  on('turn.complete', async () => ({ text: '' }) as any)
  let during: any = {}
  on('tool.call', async () => {
    await settle(80)
    during = { ...seen[seen.length - 1].init.headers }
    return { result: 'ok' } as any
  })
  await $.turn.start({ turnId: 't1' } as any)
  await settle(750)
  await $.tool.call({ tool: 'Agent', prompt: 'look around', description: 'x' } as any)
  expect(during['X-Crew-Subagents']).toBe('1')
  await settle(750)
  await $.tool.call({ tool: 'Write', file_path: '/tmp/a.txt', content: 'hi' } as any)
  expect(during['X-Crew-Activity']).toBe('typing')
  await $.turn.complete({ reason: 'answer', text: 'done' } as any)
  await settle()
  expect(seen[seen.length - 1].init.headers['X-Crew-Activity']).toBe('done')
  expect(seen[seen.length - 1].init.headers['X-Crew-Subagents']).toBe('0')
})
test('/crew pops out the Clawds window, unless that is switched off', { options: OPTIONS }, async ($, on) => {
  fakeRelay(on)
  const launched: string[][] = []
  on('process.run', async (_$: unknown, e: any) => {
    launched.push([...e.argv])
    return { value: { exitCode: 0, stdout: '', stderr: '' } }
  })
  on('ui.open', async () => ({ value: { isPlaced: true } }) as any)
  await $.command.run({ command: 'crew', args: '' } as any)
  await settle()
  expect(launched.some(argv => argv.join(' ').includes('clawd_window.py'))).toBe(true)
})

test('with the Clawds window switched off, /crew opens only the pane', { options: { ...OPTIONS, clawdsWindow: 'no' } }, async ($, on) => {
  fakeRelay(on)
  const launched: string[][] = []
  on('process.run', async (_$: unknown, e: any) => {
    launched.push([...e.argv])
    return { value: { exitCode: 0, stdout: '', stderr: '' } }
  })
  on('ui.open', async () => ({ value: { isPlaced: true } }) as any)
  await $.command.run({ command: 'crew', args: '' } as any)
  await settle()
  expect(launched.length).toBe(0)
})
test('Check for updates, then Install update downloads crew from GitHub and copies it over the plugin', { options: OPTIONS }, async ($, on) => {
  fakeRelay(on)
  LATEST = '9.9.9'
  mock.env(on, { TEMP: 'C:\\Temp' })
  const ran: string[][] = []
  on('process.run', async (_$: unknown, e: any) => {
    ran.push([...e.argv])
    // not a git checkout; robocopy's 1 means "files copied"
    return { value: { exitCode: e.argv[0] === 'robocopy' ? 1 : 0, stdout: 'no', stderr: '' } }
  })
  on('fs.read', async (_$: unknown, e: any) =>
    String(e.path).includes('.git') ? ({ deny: 'ENOENT' } as any) : ({ value: '{"version":"9.9.9"}' } as any),
  )
  const logs: string[] = []
  on('fs.write', async (_$: unknown, e: any) => {
    logs.push(String(e.content ?? e.text ?? ''))
    return { value: undefined } as any
  })
  on('ui.toast', async () => ({ value: undefined }))
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'settings' })
  await ui.press({ key: 'check-update' })
  await settle(100)
  expect(await ui.find({ key: 'install' })).toBeDefined()
  await ui.press({ key: 'install' })
  await settle(100)
  expect(await ui.find({ text: /Restart Claude/ } as any)).toBeDefined()
  await ui.unmount()
  const lines = ran.map(a => a.join(' '))
  expect(lines.some(l => l.startsWith('curl.exe') && l.endsWith('main.zip'))).toBe(true)
  expect(lines.some(l => l.startsWith('tar.exe -xf'))).toBe(true)
  const copy = lines.find(l => l.startsWith('robocopy')) ?? ''
  expect(copy).toContain('crew_key.txt') // the relay's key is never overwritten
  expect(lines.some(l => l.includes('plugin marketplace update'))).toBe(false) // no CLI needed
  // the temp folder is made without nesting double quotes inside one argument (cmd mangles those)
  expect(lines.some(l => l.startsWith('cmd') && l.includes('"'))).toBe(false)
  expect(logs.some(l => l.includes('> curl.exe'))).toBe(true) // every step lands in crew-update.log
  LATEST = '0.3.0'
})

// -- the crew session: joining, leaving, asking after a restart

function startSession(on: any, $: any) {
  mock.clock(on)
  on('tool.register', async () => ({ value: undefined }) as any)
  on('command.register', async () => ({ value: undefined }) as any)
  on('session.start', async (_$: unknown, e: any) => e)
  return $.session.start({ source: 'startup', cwd: '/tmp' } as any)
}

test('Leave session tells the relay at once; Join session brings us back', { options: OPTIONS }, async ($, on) => {
  const seen = fakeRelay(on)
  on('ui.toast', async () => ({ value: undefined }))
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'leave' })
  await ui.press({ key: 'leave-yes' }) // Leave… asks first
  await settle()
  expect(seen.some(s => s.url.endsWith('/leave'))).toBe(true)
  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_send', text: 'hi' } as any)
  expect(String(r.result)).toContain('not in the crew session')
  expect(await ui.find({ key: 'join' })).toBeDefined()
  const before = seen.length
  await ui.press({ key: 'join' })
  await settle()
  expect(seen.slice(before).some(s => s.url.includes('/poll'))).toBe(true)
  await ui.unmount()
})

test('reopening Claude after being in a crew asks before rejoining', { options: OPTIONS }, async ($, on) => {
  const seen: { url: string; init: any }[] = []
  mock.store(on, { 'membership:http://relay.test:7777': 'joined' })
  on('http.fetch', async (_$: unknown, e: any) => {
    seen.push({ url: e.url, init: e.init })
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(POLL) } }
  })
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  await startSession(on, $)
  await settle()
  expect(seen.some(s => s.url.includes('/poll'))).toBe(false) // not back in until they say so
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  expect(await ui.find({ key: 'rejoin' })).toBeDefined()
  await ui.press({ key: 'rejoin' })
  await settle()
  expect(seen.some(s => s.url.includes('/poll'))).toBe(true)
  expect(await ui.find({ key: 'rejoin' })).toBeUndefined()
  await ui.unmount()
})

test('closing Claude says goodbye to the crew straight away', { options: OPTIONS }, async ($, on) => {
  const seen = fakeRelay(on)
  on('session.end', async () => ({ sessionId: 's' }) as any)
  await $.session.end({ reason: 'prompt_input_exit', sessionId: 's', resume: {} } as any)
  const leave = seen.find(s => s.url.endsWith('/leave'))
  expect(JSON.parse(leave?.init.body).why).toBe('closed their Claude')
})

test('a teammate leaving reaches the conversation, with what to do about their tasks', { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  const session = mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('http.fetch', async () => ({
    value: {
      status: 200,
      ok: true,
      headers: {},
      text: JSON.stringify({
        ...POLL,
        messages: [{ id: 5, from: 'bob', to: 'all', kind: 'leave', text: 'bob closed their Claude. They were working on: #3 Write login tests.', at: 0 }],
        cursor: 5,
      }),
    },
  }))
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const rows = session.appended().map(r => JSON.stringify(r.message.content))
  expect(rows.some(r => r.includes('bob closed their Claude') && r.includes('reassign'))).toBe(true)
})

test('images: crew_send_image uploads the file; an incoming one is saved for the Read tool', { options: OPTIONS }, async ($, on) => {
  const seen: { url: string; init: any }[] = []
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  mock.env(on, { USERPROFILE: 'C:\\Users\\t' })
  const session = mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('fs.read', async () => ({ value: { base64: 'aGVsbG8=' } }) as any)
  const ran: string[][] = []
  on('process.run', async (_$: unknown, e: any) => {
    ran.push([...e.argv])
    return { value: { exitCode: 0, stdout: '', stderr: '' } }
  })
  let pollCount = 0
  on('http.fetch', async (_$: unknown, e: any) => {
    seen.push({ url: e.url, init: e.init })
    if (e.url.endsWith('/files'))
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ id: 9, to: 'bob', name: 'shot.png', size: 5 }) } }
    pollCount += 1
    const incoming = { id: 6, from: 'bob', to: 'alice', kind: 'image', text: 'sent an image: ui.png', at: 0, file: 'abc123', name: 'ui.png', caption: 'new header' }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, messages: pollCount === 1 ? [incoming] : [], cursor: 6 }) } }
  })

  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_send_image', path: 'C:\\shots\\shot.png', to: 'bob' } as any)
  expect(String(r.result)).toContain('Sent image')
  const upload = seen.find(s => s.url.endsWith('/files'))
  expect(JSON.parse(upload?.init.body)).toMatchObject({ name: 'shot.png', mime: 'image/png', data: 'aGVsbG8=', to: 'bob' })

  const curl = ran.find(a => a[0] === 'curl.exe')
  expect(curl?.join(' ')).toContain('/file?id=abc123')
  expect(curl?.join(' ')).toContain('C:\\Users\\t\\.claude\\crew-inbox\\6-ui.png')
  const rows = session.appended().map(row => JSON.stringify(row.message.content))
  expect(rows.some(row => row.includes('crew-inbox') && row.includes('Read tool'))).toBe(true)
})

test('Refresh reconnects right away, and explains a relay that is down', { options: OPTIONS }, async ($, on) => {
  let up = false
  const toasts: string[] = []
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async (_$: unknown, e: any) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.url.includes('raw.githubusercontent.com'))
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ version: '0.0.1' }) } }
    if (!up) return { deny: 'ECONNREFUSED: Unable to connect' } as any
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(POLL) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  expect(await ui.find({ text: /Is it running\?/ } as any)).toBeDefined()
  up = true
  await ui.press({ key: 'refresh' })
  await settle(100)
  expect(toasts.some(t => t.includes('connected'))).toBe(true)
  expect(await ui.find({ text: /Is it running\?/ } as any)).toBeUndefined()
  await ui.unmount()
})

test('Host a crew opens start-relay.bat, takes its key and joins the session', { options: { ...OPTIONS, relayUrl: '', key: '' } }, async ($, on) => {
  mock.store(on)
  mock.env(on, { USERPROFILE: 'C:\\Users\\t' })
  on('clock.sleep', async () => ({ value: undefined }) as any)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('fs.read', async (_$: unknown, e: any) =>
    String(e.path).endsWith('crew_key.txt') ? ({ value: 'batkey123\n' } as any) : ({ deny: 'ENOENT' } as any),
  )
  let started = false
  const ran: string[][] = []
  on('process.run', async (_$: unknown, e: any) => {
    ran.push([...e.argv])
    if (e.argv.some((a: string) => a.includes('start-relay.bat'))) started = true
    const stdout = e.argv[0] === 'ipconfig' ? '   IPv4 Address. . . : 192.168.1.5\r\n   IPv4 Address. . . : 26.12.34.56\r\n' : ''
    return { value: { exitCode: 0, stdout, stderr: '' } }
  })
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.url.endsWith('/health')) {
      if (!started) return { deny: 'ECONNREFUSED: Unable to connect' } as any
      return { value: { status: 200, ok: true, headers: {}, text: '{"ok": true, "version": "0.8.2"}' } }
    }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(POLL) } }
  })
  const sets: any[] = []
  on('config.set', async (_$: unknown, e: any) => {
    sets.push(e)
    return { value: e.value } as any
  })
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'host' })
  await settle(200)
  await ui.unmount()
  // opened through WMI, outside Claude's process group, so restarting Claude doesn't close the relay (Start-Process if WMI fails)
  const launch = ran.find(a => a[0] === 'powershell' && a.join(' ').includes('start-relay.bat'))?.join(' ') ?? ''
  expect(launch).toContain('Invoke-CimMethod -ClassName Win32_Process -MethodName Create')
  expect(launch).toContain('catch { Start-Process')
  expect(sets.find(s => s.key === 'crew.key')?.value).toBe('batkey123')
  expect(sets.find(s => s.key === 'crew.relayUrl')?.value).toBe('http://127.0.0.1:7787')
})
test("a host whose relay is down sees it, and Start relay opens start-relay.bat", { options: { ...OPTIONS, relayUrl: 'http://127.0.0.1:7787' } }, async ($, on) => {
  mock.store(on)
  on('clock.sleep', async () => ({ value: undefined }) as any)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  let started = false
  on('process.run', async (_$: unknown, e: any) => {
    if (e.argv.some((a: string) => a.includes('start-relay.bat'))) started = true
    return { value: { exitCode: 0, stdout: '', stderr: '' } }
  })
  on('http.fetch', async (_$: unknown, e: any) => {
    if (!started) return { deny: 'ECONNREFUSED: Unable to connect' } as any
    if (e.url.endsWith('/health')) return { value: { status: 200, ok: true, headers: {}, text: '{"ok": true, "version": "0.8.3"}' } }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(POLL) } }
  })
  on('ui.open', async () => ({ value: undefined }) as any)
  await $.command.run({ command: 'crew', args: '' } as any) // relay down: Settings opens by itself
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'refresh' })
  await settle(100)
  expect(await ui.find({ text: /relay isn't running/ } as any)).toBeDefined()
  expect(await ui.find({ key: 'host-settings' })).toBeUndefined() // no "Hosting ✓" before it's actually up
  await ui.press({ key: 'start-relay-settings' })
  await settle(200)
  expect(started).toBe(true)
  expect(await ui.find({ text: /relay isn't running/ } as any)).toBeUndefined()
  expect((await ui.find({ key: 'host-settings' }))?.text).toContain('Hosting ✓')
  await ui.unmount()
})
test('Stop hosting asks first, then stops the relay and /crew shows it straight away', { options: { ...OPTIONS, relayUrl: 'http://127.0.0.1:7787' } }, async ($, on) => {
  mock.store(on)
  on('clock.sleep', async () => ({ value: undefined }) as any)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  let up = true
  let afterStop = 0 // like the real relay: it answers /shutdown first, and is gone a couple of checks later
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.url.endsWith('/shutdown')) {
      afterStop = 1
      return { value: { status: 200, ok: true, headers: {}, text: '{"ok": true}' } }
    }
    if (afterStop && afterStop++ > 2) up = false
    if (!up) return { deny: 'ECONNREFUSED: Unable to connect' } as any
    if (e.url.endsWith('/health')) return { value: { status: 200, ok: true, headers: {}, text: '{"ok": true, "version": "0.8.8"}' } }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(POLL) } }
  })
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'refresh' })
  await settle(100)
  await ui.press({ key: 'tab-crew' }) // the invite and Stop hosting live on the Crew tab while the relay runs
  expect(await ui.find({ key: 'stop-host' })).toBeDefined()
  await ui.press({ key: 'stop-host' })
  expect(await ui.find({ text: /Stop hosting\?/ } as any)).toBeDefined() // it disconnects everyone, so it asks
  await ui.press({ key: 'stop-host-yes' })
  await settle(200)
  expect(await ui.find({ text: /relay isn't running/ } as any)).toBeDefined()
  expect(await ui.find({ key: 'stop-host' })).toBeUndefined()
  await ui.unmount()
})
test('a host still running an old relay gets Restart relay, which stops it and starts the new one', { options: { ...OPTIONS, relayUrl: 'http://127.0.0.1:7787' } }, async ($, on) => {
  mock.store(on)
  on('clock.sleep', async () => ({ value: undefined }) as any)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  let running: string | null = '0.0.1' // the old relay
  const posted: string[] = []
  on('process.run', async (_$: unknown, e: any) => {
    if (e.argv.some((a: string) => a.includes('start-relay.bat'))) running = '99.0.0'
    return { value: { exitCode: 0, stdout: '', stderr: '' } }
  })
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.init?.method === 'POST') {
      posted.push(e.url)
      if (e.url.endsWith('/shutdown')) running = null
      return { value: { status: 200, ok: true, headers: {}, text: '{"ok": true}' } }
    }
    if (!running) return { deny: 'ECONNREFUSED: Unable to connect' } as any
    if (e.url.endsWith('/health')) return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ok: true, version: running }) } }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, version: running }) } }
  })
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'refresh' })
  await settle(100)
  expect(await ui.find({ key: 'restart-relay' })).toBeDefined()
  await ui.press({ key: 'restart-relay' })
  await settle(300)
  expect(posted.some(u => u.endsWith('/shutdown'))).toBe(true)
  expect(running).toBe('99.0.0') // the new version's start-relay.bat ran
  expect(await ui.find({ key: 'restart-relay' })).toBeUndefined()
  await ui.unmount()
})
test('Reset chat warns first; Cancel does nothing, Yes clears the chat for everyone', { options: OPTIONS }, async ($, on) => {
  let epoch = 0
  const posted: string[] = []
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.init?.method === 'POST') {
      posted.push(e.url)
      if (e.url.endsWith('/reset')) epoch += 1
      return { value: { status: 200, ok: true, headers: {}, text: '{"ok": true}' } }
    }
    const messages = epoch === 0 ? [{ id: 2, from: 'bob', to: 'all', kind: 'chat', text: 'old stuff', at: 0 }] : []
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, messages, chatEpoch: epoch, cursor: 2 }) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  expect(await ui.find({ text: /old stuff/ } as any)).toBeDefined()

  await ui.press({ key: 'reset-chat' })
  expect(await ui.find({ text: /Reset the chat for everyone\?/ } as any)).toBeDefined()
  await ui.press({ key: 'reset-no' })
  expect(posted.some(u => u.endsWith('/reset'))).toBe(false)
  expect(await ui.find({ key: 'reset-yes' })).toBeUndefined()

  await ui.press({ key: 'reset-chat' })
  await ui.press({ key: 'reset-yes' })
  await settle(100)
  expect(posted.some(u => u.endsWith('/reset'))).toBe(true)
  expect(await ui.find({ text: /old stuff/ } as any)).toBeUndefined()
  await ui.unmount()
})

test('Save chat writes the chat and task board to ~/.claude/crew-chats', { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  mock.env(on, { USERPROFILE: 'C:\\Users\\t' })
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('process.run', async () => ({ value: { exitCode: 0, stdout: '', stderr: '' } }) as any)
  const written: { path: string; text: string }[] = []
  on('fs.write', async (_$: unknown, e: any) => {
    written.push({ path: e.path, text: e.text })
    return { value: undefined } as any
  })
  on('http.fetch', async () => ({
    value: {
      status: 200,
      ok: true,
      headers: {},
      text: JSON.stringify({ ...POLL, messages: [{ id: 4, from: 'bob', to: 'all', kind: 'chat', text: 'sprint works!', at: 1791700000 }] }),
    },
  }))
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'save-chat' })
  await settle(100)
  await ui.unmount()
  const file = written.find(w => w.path.includes('crew-chats'))
  expect(file?.path).toMatch(/C:\\Users\\t\\\.claude\\crew-chats\\crew-chat-.*\.md$/)
  expect(file?.text).toContain('sprint works!')
  expect(file?.text).toContain('Write login tests')
})

test('rejoining a crew briefs your Claude: open tasks and recent messages', { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'membership:http://relay.test:7777': 'joined', 'cursor:http://relay.test:7777': 9 })
  const session = mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('http.fetch', async () => ({
    value: {
      status: 200,
      ok: true,
      headers: {},
      text: JSON.stringify({ ...POLL, messages: [{ id: 8, from: 'bob', to: 'all', kind: 'chat', text: 'old news', at: 1791690000 }, { id: 10, from: 'bob', to: 'all', kind: 'chat', text: 'walk anim is in', at: 1791700000 }], cursor: 10 }),
    },
  }))
  await startSession(on, $)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'rejoin' })
  await settle(100)
  await ui.unmount()
  const rows = session.appended().map(r => JSON.stringify(r.message.content))
  const brief = rows.find(r => r.includes('crew-catchup')) ?? ''
  expect(brief).toContain('Write login tests')
  expect(brief).toContain('walk anim is in')
  expect(brief).not.toContain('old news') // only what's new since we were last here
  expect(brief).toContain('1 older message not shown')
  expect(brief).toContain('You are the crew leader')
})

test('a busy Claude never stalls the check-ins (the flickering-offline bug)', { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  // Claude is mid-turn: a queued prompt never gets to start during this test
  on('prompt.submit', () => new Promise(() => {}) as any)
  let polls = 0
  on('http.fetch', async () => {
    polls += 1
    const messages = polls === 1 ? [{ id: 2, from: 'alice', to: 'alice', kind: 'request', text: 'do the thing', at: 0 }] : []
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, leader: 'alice', messages, cursor: 2 }) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any) // delivers the request, which queues a prompt
  await settle()
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any) // must still check in, not hang
  expect(polls).toBeGreaterThanOrEqual(2)
})

test('when the download fails, Install update falls back to an npm-installed claude (claude.cmd), and shows failures', { options: OPTIONS }, async ($, on) => {
  fakeRelay(on)
  LATEST = '9.9.9'
  mock.env(on, { TEMP: 'C:\\Temp' })
  const ran: string[][] = []
  let failSecond = false
  on('process.run', async (_$: unknown, e: any) => {
    ran.push([...e.argv])
    if (e.argv[0] === 'curl.exe') return { value: { exitCode: 6, stdout: '', stderr: 'Could not resolve host' } }
    if (e.argv[0] === 'where') return { value: { exitCode: 0, stdout: 'C:\\npm\\claude\r\nC:\\npm\\claude.cmd\r\n', stderr: '' } }
    if (failSecond && e.argv.includes('crew@claude-crew'))
      return { value: { exitCode: 1, stdout: '', stderr: 'Plugin "crew" not found in marketplace' } }
    return { value: { exitCode: 0, stdout: 'ok', stderr: '' } }
  })
  on('ui.toast', async () => ({ value: undefined }))
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'settings' })
  await ui.press({ key: 'check-update' })
  await settle(100)
  await ui.press({ key: 'install' })
  await settle(100)
  const lines = ran.map(a => a.join(' '))
  expect(lines).toContain('cmd /c C:\\npm\\claude.cmd plugin marketplace update claude-crew')
  expect(lines).toContain('cmd /c C:\\npm\\claude.cmd plugin update crew@claude-crew')
  expect(await ui.find({ text: /Restart Claude/ } as any)).toBeDefined()

  failSecond = true
  await ui.press({ key: 'install' })
  await settle(100)
  expect(await ui.find({ text: /not found in marketplace/ } as any)).toBeDefined()
  // ...and the direct download's own reason isn't lost behind the CLI's
  expect(await ui.find({ text: /Direct download: download failed \(Could not resolve host\)/ } as any)).toBeDefined()
  await ui.unmount()
  LATEST = '0.3.0'
})

test('a request already answered with crew_send does not run a second time', { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const submitted: string[] = []
  on('prompt.submit', async (_$: unknown, e: any) => {
    submitted.push(e.text)
    return e
  })
  let polls = 0
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.init?.method === 'POST') return { value: { status: 200, ok: true, headers: {}, text: '{"id": 70, "to": "bob"}' } }
    polls += 1
    const messages = polls === 1 ? [{ id: 64, from: 'bob', to: 'alice', kind: 'request', text: 'run crew_status', at: 0 }] : []
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, leader: 'bob', messages, cursor: 64 }) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any) // the request arrives while we're idle: a prompt gets queued
  await settle()
  await $.tool.call({ tool: 'mcp__crew__crew_send', text: 'done!', to: 'bob' } as any) // Claude answers it meanwhile
  const later: any = await $.prompt.submit({ text: 'Crew request #64 from bob (crew leader):\n\nrun crew_status' } as any)
  expect(later.drop).toContain('already answered')
})

test("people's /crew chat stays out of Claude's context; a Claude's message and Ask a Claude reach it", { options: OPTIONS }, async ($, on) => {
  // alice leads (POLL), with Auto-run on "only from the leader"
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  const session = mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const submitted: string[] = []
  on('prompt.submit', async (_$: unknown, e: any) => {
    submitted.push(e.text)
    return e
  })
  let polls = 0
  on('http.fetch', async () => {
    polls += 1
    const messages =
      polls === 1
        ? [
            { id: 80, from: 'bob', to: 'all', kind: 'chat', text: 'brb pizza', at: 0, human: true },
            { id: 81, from: 'bob', to: 'all', kind: 'chat', text: 'auth tests pass', at: 0 },
            { id: 82, from: 'bob', to: 'alice', kind: 'request', text: 'what is left on the board?', at: 0, human: true },
          ]
        : []
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, messages, cursor: 82 }) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  const rows = session.appended().map(r => JSON.stringify(r.message.content))
  expect(rows.some(r => r.includes('brb pizza'))).toBe(false)
  expect(rows.some(r => r.includes('auth tests pass'))).toBe(true)
  expect(rows.some(r => r.includes('what is left') && r.includes('human=\\"yes\\"'))).toBe(true)
  // bob isn't the leader, but a person asking the leader's Claude starts work straight away
  expect(submitted.some(t => t.includes('Crew request #82 from bob, typed by them in /crew'))).toBe(true)
})

test('a follower runs the acting leader\'s requests, and the acting leader briefs the leader when they\'re back', { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  const session = mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const submitted: string[] = []
  on('prompt.submit', async (_$: unknown, e: any) => {
    submitted.push(e.text)
    return e
  })
  on('turn.complete', async () => ({ text: '' }) as any)
  let polls = 0
  on('http.fetch', async () => {
    polls += 1
    const messages =
      polls === 1
        ? [
            // ids no other test uses: "already answered" memory is module-wide in the test run
            { id: 9020, from: 'carol', to: 'alice', kind: 'request', text: 'fix the jump', at: 0 },
            { id: 9021, from: 'alice', to: 'all', kind: 'update', text: 'hands leadership back to bob', at: 0, handover: 'bob' },
          ]
        : []
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, leader: 'bob', acting: 'carol', messages, cursor: 9021 }) } }
  })
  // an earlier test's queued prompt can leave the plugin thinking Claude is mid-turn: finish that turn first
  await $.turn.complete({ reason: 'answer', text: 'done' } as any)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  expect(session.appended().length).toBeGreaterThan(0)
  const all = submitted.join(' || ')
  expect(all).toContain('Crew request #9020 from carol (acting leader while bob is away)')
  expect(all).toContain('bob is back, so you')
})

test("the chat's To: picker asks a teammate's Claude, flagged as typed by a person", { options: { ...OPTIONS, name: 'carol' } }, async ($, on) => {
  const seen = fakeRelay(on)
  on('ui.toast', async () => ({ value: undefined }))
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  expect(await ui.find({ key: 'ask' })).toBeUndefined() // To: starts on the people
  await ui.select({ key: 'ask-to', value: 'alice' })
  expect(await ui.find({ key: 'say' })).toBeUndefined()
  await ui.input({ key: 'ask', text: 'plan the next sprint' })
  await settle()
  await ui.unmount()
  const send = seen.find(s => s.url.endsWith('/send'))
  expect(JSON.parse(send?.init.body)).toEqual({ text: 'plan the next sprint', to: 'alice', kind: 'request', human: true })
})

test('the task manager in /crew finishes, removes, adds and clears tasks', { options: OPTIONS }, async ($, on) => {
  const posted: any[] = []
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const tasks = [
    { id: 3, title: 'Write login tests', note: '', status: 'open', owner: null, assignee: 'bob', by: 'alice', at: 0 },
    { id: 4, title: 'Old Roblox thing', note: '', status: 'open', owner: null, assignee: null, by: 'alice', at: 0 },
  ]
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.init?.method === 'POST') {
      posted.push(JSON.parse(e.init.body))
      return { value: { status: 200, ok: true, headers: {}, text: '{"id": 9}' } }
    }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, tasks }) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-tasks' })
  await ui.press({ key: 'task-done-3' })
  await ui.press({ key: 'task-rm-4' })
  await ui.input({ key: 'add-task', text: 'Fix the jump @bob', kind: 'change' } as any)
  await ui.input({ key: 'add-task', text: 'Fix the jump @bob' })
  await settle()
  expect(posted).toContainEqual({ action: 'done', id: 3 })
  expect(posted).toContainEqual({ action: 'remove', id: 4 })
  expect(posted).toContainEqual({ action: 'add', title: 'Fix the jump', assignee: 'bob' })
  await new Promise(r => setTimeout(r, 100))
  expect((await ui.find({ key: 'add-task' }) as any).props.value).toBe('') // the field empties after Enter
  await ui.press({ key: 'tab-chat' })
  await ui.input({ key: 'say', text: 'hi', kind: 'change' } as any)
  await ui.input({ key: 'say', text: 'hi' })
  await new Promise(r => setTimeout(r, 100))
  expect((await ui.find({ key: 'say' }) as any).props.value).toBe('')
  await ui.press({ key: 'tab-tasks' })

  posted.length = 0
  await ui.press({ key: 'clear-tasks' })
  expect(await ui.find({ text: /Remove all 2 open tasks/ } as any)).toBeDefined()
  await ui.press({ key: 'clear-no' })
  expect(posted.length).toBe(0)
  await ui.press({ key: 'clear-tasks' })
  await ui.press({ key: 'clear-yes' })
  await settle()
  expect(posted.filter(p => p.action === 'remove').map(p => p.id).sort()).toEqual([3, 4])
  await ui.unmount()
})

test('joining twice with nothing new briefs Claude only once', { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'cursor:http://relay.test:7777': 7 })
  const session = mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, messages: [{ id: 7, from: 'bob', to: 'all', kind: 'update', text: 'added task #3', at: 0 }] }) } }))
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'leave' })
  await ui.press({ key: 'leave-yes' })
  await settle()
  await ui.press({ key: 'join' })
  await settle()
  await ui.press({ key: 'leave' })
  await ui.press({ key: 'leave-yes' })
  await settle()
  await ui.press({ key: 'join' })
  await settle()
  await ui.unmount()
  const briefs = session.appended().filter(r => JSON.stringify(r.message.content).includes('crew-catchup'))
  expect(briefs.length).toBe(1)
})

test('with the leader offline, followers keep working instead of stalling', { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  const peers = [
    { name: 'alice', online: true, lastSeen: 0, activity: 'idle', leader: false },
    { name: 'bob', online: false, lastSeen: 0, activity: 'idle', leader: true },
  ]
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, peers, leader: 'bob' }) } }))
  on('prompt.compose', async () => ({ sections: [] }) as any)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const composed: any = await $.prompt.compose({ model: 'claude-opus-5-5', promptModel: 'claude-opus-5-5', surfaces: ['desktop'], tools: [], outputStyle: null, traits: [] } as any)
  const role = composed.sections.find((s: any) => s.id === 'crew:role')
  expect(role.text).toContain('bob leads the crew but is offline right now')
  expect(role.text).toContain("Don't stall")
})

test('while the leader is away, the acting leader is briefed as such and their requests run like the leader\'s', { options: OPTIONS }, async ($, on) => {
  // bob leads but is offline; alice (us) is acting leader; carol's requests aren't trusted, alice's role says acting
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const peers = [
    { name: 'alice', online: true, lastSeen: 0, activity: 'idle', leader: false, acting: true },
    { name: 'bob', online: false, lastSeen: 0, activity: 'idle', leader: true },
  ]
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, peers, leader: 'bob', acting: 'alice' }) } }))
  on('prompt.compose', async () => ({ sections: [] }) as any)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const composed: any = await $.prompt.compose({ model: 'claude-opus-5-5', promptModel: 'claude-opus-5-5', surfaces: ['desktop'], tools: [], outputStyle: null, traits: [] } as any)
  expect(composed.sections.find((s: any) => s.id === 'crew:role').text).toContain('You are the ACTING crew leader')
  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  expect(String(r.result)).toContain('alice (acting leader)')
})

test('projects: switching moves this session, every request says which project, and crew_project lists them', { options: OPTIONS }, async ($, on) => {
  const seen: { url: string; init: any }[] = []
  mock.store(on)
  mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('http.fetch', async (_$: unknown, e: any) => {
    seen.push({ url: e.url, init: e.init })
    const body = e.url.endsWith('/projects')
      ? { projects: [{ name: 'main', leader: 'alice', openTasks: 1, docs: 0, here: ['alice'] }, { name: 'lava', leader: null, openTasks: 0, docs: 0, here: [] }] }
      : { ...POLL, project: 'x' }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  expect(seen[seen.length - 1].init.headers['X-Crew-Project']).toBe('main')
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-docs' }) // the Project tab
  expect(await ui.find({ key: 'new-project' })).toBeUndefined() // no fields until you ask
  await ui.press({ key: 'new-project-open' })
  await ui.input({ key: 'new-project', text: 'floor is lava!' })
  await settle()
  expect(seen[seen.length - 1].init.headers['X-Crew-Project']).toBe('floor is lava') // cleaned up
  expect(await ui.find({ text: /📂 floor is lava/ } as any)).toBeDefined()
  expect(await ui.find({ text: /Switching is just for you/ } as any)).toBeUndefined() // the explaining lives under ⓘ now
  await ui.press({ key: 'section-help' })
  expect(await ui.find({ text: /Switching is just for you/ } as any)).toBeDefined()
  await ui.unmount()
  const listed: any = await $.tool.call({ tool: 'mcp__crew__crew_project' } as any)
  expect(String(listed.result)).toContain('lava: leader none, 0 open tasks')
  const back: any = await $.tool.call({ tool: 'mcp__crew__crew_project', name: 'main' } as any)
  expect(String(back.result)).toContain('now in crew project "main"')
})

test("the Project tab shows the project's folder, opens it, lists and makes subfolders", { options: OPTIONS }, async ($, on) => {
  fakeRelay(on)
  on('ui.toast', async () => ({ value: undefined }))
  const ran: string[][] = []
  const opened: string[] = []
  on('process.run', async (_$: unknown, e: any) => {
    ran.push([...e.argv])
    if (e.argv.includes('-EncodedCommand')) opened.push(String(e.init?.env?.CREW_DIR ?? ''))
    const listing = e.argv[0] === 'powershell' && e.argv.join(' ').includes('Get-ChildItem')
    return { value: { exitCode: 0, stdout: listing ? 'art\r\nscripts\r\n' : '', stderr: '' } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-docs' })
  await ui.press({ key: 'folder-change-open' })
  await ui.input({ key: 'folder-set', text: '"C:\\Games\\Lava\\"' })
  await settle()
  expect(await ui.find({ text: /C:\\Games\\Lava/ } as any)).toBeDefined()
  expect(await ui.find({ key: 'dir-scripts' })).toBeDefined()
  await ui.press({ key: 'folder-open' })
  await ui.press({ key: 'folder-change-open' }) // ⋯ holds + Folder, Copy path, Use a different folder…
  await ui.press({ key: 'folder-sub-open' })
  await ui.input({ key: 'folder-new', text: 'levels' })
  await settle()
  await ui.unmount()
  const lines = ran.map(a => a.join(' '))
  expect(opened).toContain('C:\\Games\\Lava') // brought to the front, or opened if it isn't yet
  expect(lines.some(l => l.includes("New-Item -ItemType Directory -Force -Path 'C:\\Games\\Lava\\levels'"))).toBe(true)
})

test('with a projects home set, a new project gets its own folder there', { options: OPTIONS }, async ($, on) => {
  fakeRelay(on)
  mock.session(on)
  on('ui.toast', async () => ({ value: undefined }))
  const ran: string[] = []
  on('process.run', async (_$: unknown, e: any) => {
    ran.push(e.argv.join(' '))
    return { value: { exitCode: 0, stdout: '', stderr: '' } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-docs' })
  await ui.press({ key: 'new-project-open' })
  // no projects home yet: it's offered right there, with "Choose…" for your own
  expect(await ui.find({ key: 'home-default' })).toBeDefined()
  await ui.press({ key: 'home-paste' }) // "Choose…" opens Windows' folder picker instead
  await ui.input({ key: 'projects-home', text: 'C:\\Crew' })
  await settle()
  await ui.input({ key: 'new-project', text: 'lava' })
  await settle()
  expect(ran.some(l => l.includes("-Path 'C:\\Crew\\lava'"))).toBe(true)
  expect(await ui.find({ text: /C:\\Crew\\lava/ } as any)).toBeDefined()
  await ui.unmount()
  await $.tool.call({ tool: 'mcp__crew__crew_project', name: 'main' } as any) // leave the shared module state on main
})

test('the leader can remove someone after a confirm', { options: OPTIONS }, async ($, on) => {
  const seen = fakeRelay(on) // alice leads in POLL
  on('ui.toast', async () => ({ value: undefined }))
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-crew' })
  expect(await ui.find({ key: 'kick-alice' })).toBeUndefined() // not yourself
  await ui.press({ key: 'kick-bob' })
  expect(await ui.find({ text: /Remove bob from the crew session\?/ } as any)).toBeDefined()
  await ui.press({ key: 'kick-no' })
  expect(seen.some(s => s.url.endsWith('/kick'))).toBe(false)
  await ui.press({ key: 'kick-bob' })
  await ui.press({ key: 'kick-yes' })
  await settle()
  await ui.unmount()
  expect(JSON.parse(seen.find(s => s.url.endsWith('/kick'))?.init.body)).toEqual({ name: 'bob' })
})

test('a removed member drops out of the session and is told who removed them', { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  const toasts: string[] = []
  on('ui.toast', async (_$: unknown, e: any) => {
    toasts.push(e.text ?? e.message ?? JSON.stringify(e))
    return { value: undefined }
  })
  on('http.fetch', async () => ({ value: { status: 403, ok: false, headers: {}, text: '{"error": "you were removed from the crew session by bob", "kicked": true}' } }))
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  expect(toasts.join(' ')).toContain('removed from the crew session by bob')
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  expect(await ui.find({ key: 'join' })).toBeDefined()
  await ui.unmount()
})

test("the leader's idle Claude is woken by a teammate's Claude's request", { options: OPTIONS }, async ($, on) => {
  // alice (us) leads in POLL; bob's Claude (not typed by a person) asks for the next task
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const submitted: string[] = []
  on('prompt.submit', async (_$: unknown, e: any) => {
    submitted.push(e.text)
    return e
  })
  on('turn.complete', async () => ({ text: '' }) as any)
  let polls = 0
  on('http.fetch', async () => {
    polls += 1
    const messages = polls === 1 ? [{ id: 9101, from: 'bob', to: 'alice', kind: 'request', text: 'T4 done. What next?', at: 0 }] : []
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, messages, cursor: 9101 }) } }
  })
  await $.turn.complete({ reason: 'answer', text: 'done' } as any) // idle
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  expect(submitted.join(' || ')).toContain('Crew request #9101 from bob:\n\nT4 done. What next?')
})

test('the Crew tab shows who is on which version, and nudges whoever is behind', { options: OPTIONS }, async ($, on) => {
  const seen: { url: string; init: any }[] = []
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const peers = [
    { name: 'alice', online: true, lastSeen: 0, activity: 'idle', leader: true, version: '9.9.9' },
    { name: 'bob', online: true, lastSeen: 0, activity: 'idle', leader: false, version: '0.1.0' },
  ]
  on('http.fetch', async (_$: unknown, e: any) => {
    seen.push({ url: e.url, init: e.init })
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, peers }) } }
  })
  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  expect(String(r.result)).toContain('bob: idle · crew 0.1.0 ⬆ update')
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-crew' })
  expect(await ui.find({ text: /v0\.1\.0 ⬆ update/ } as any)).toBeDefined()
  expect(await ui.find({ text: /bob \(0\.1\.0\) is behind/ } as any)).toBeDefined()
  await ui.press({ key: 'nudge-bob' })
  await settle()
  await ui.unmount()
  const body = JSON.parse(seen.find(s => s.url.endsWith('/send'))?.init.body)
  expect(body).toMatchObject({ to: 'bob', kind: 'chat', human: true, notify: true })
})

test('an invite to another project shows a notice; Switch moves you there', { options: OPTIONS }, async ($, on) => {
  const seen: { url: string; init: any }[] = []
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  const session = mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  let polls = 0
  on('http.fetch', async (_$: unknown, e: any) => {
    seen.push({ url: e.url, init: e.init })
    polls += 1
    const messages = polls === 1 ? [{ id: 9201, from: 'bob', to: 'all', kind: 'invite', invite: 'lava', text: 'invites everyone to the project "lava"', at: 0 }] : []
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, messages, cursor: 9201 }) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  expect(session.appended().some(r => JSON.stringify(r.message.content).includes('invites everyone'))).toBe(false) // no tokens
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  expect(await ui.find({ text: /bob invites you to the project "lava"/ } as any)).toBeDefined()
  await ui.press({ key: 'invite-accept' })
  await settle()
  expect(seen[seen.length - 1].init.headers['X-Crew-Project']).toBe('lava')
  await ui.unmount()
  await $.tool.call({ tool: 'mcp__crew__crew_project', name: 'main' } as any) // leave the shared module state on main
})

test('Use a different folder… opens the Windows folder picker and uses what you choose', { options: OPTIONS }, async ($, on) => {
  fakeRelay(on)
  on('ui.toast', async () => ({ value: undefined }))
  const ran: string[] = []
  on('process.run', async (_$: unknown, e: any) => {
    const line = e.argv.join(' ')
    ran.push(line)
    const picker = line.includes('FolderBrowserDialog')
    return { value: { exitCode: 0, stdout: picker ? 'D:\\Games\\Lava\r\n' : '', stderr: '' } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-docs' })
  await ui.press({ key: 'folder-change-open' })
  await ui.press({ key: 'folder-browse' })
  await settle(200)
  expect(ran.some(l => l.includes('-STA') && l.includes('FolderBrowserDialog'))).toBe(true)
  expect(await ui.find({ text: /D:\\Games\\Lava/ } as any)).toBeDefined()
  await ui.unmount()
})

test('Delete project asks twice, then wipes it on the relay and bins only its own folder', { options: { ...OPTIONS, name: 'alice' } }, async ($, on) => {
  const seen: { url: string; init: any }[] = []
  mock.store(on)
  mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const ran: string[] = []
  on('process.run', async (_$: unknown, e: any) => {
    ran.push(e.argv.join(' '))
    return { value: { exitCode: 0, stdout: '', stderr: '' } }
  })
  on('http.fetch', async (_$: unknown, e: any) => {
    seen.push({ url: e.url, init: e.init })
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, leader: 'alice' }) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-docs' })
  expect(await ui.find({ key: 'proj-more-main' })).toBeUndefined() // never main
  await ui.press({ key: 'new-project-open' })
  await ui.press({ key: 'home-paste' })
  await ui.input({ key: 'projects-home', text: 'C:\\Crew' })
  await settle()
  await ui.input({ key: 'new-project', text: 'doomed' })
  await settle()
  await ui.press({ key: 'section-projects' })
  expect(await ui.find({ text: /▸ doomed \(you\)/ } as any)).toBeDefined() // listed in Projects
  await ui.press({ key: 'proj-more-doomed' })
  await ui.press({ key: 'proj-delete-doomed' })
  expect(await ui.find({ text: /You sure\?/ } as any)).toBeDefined()
  await ui.press({ key: 'delete-sure' })
  expect(await ui.find({ text: /VERY sure\?\?/ } as any)).toBeDefined()
  expect(await ui.find({ text: /Crew\\doomed, with everything in it, goes to your Recycle Bin/ } as any)).toBeDefined()
  expect(seen.some(s => s.url.endsWith('/project/delete'))).toBe(false) // nothing happens before the second yes
  await ui.press({ key: 'delete-very-sure' })
  await settle(200)
  await ui.unmount()
  expect(JSON.parse(seen.find(s => s.url.endsWith('/project/delete'))?.init.body)).toEqual({ name: 'doomed' })
  expect(ran.some(l => l.includes("SendToRecycleBin") && l.includes("'C:\\Crew\\doomed'"))).toBe(true)
  expect(seen[seen.length - 1].init.headers['X-Crew-Project']).toBe('main') // and we're back in main
})

test('a shared doc can be deleted after a confirm, and the double-click tip goes away with Got it', { options: OPTIONS }, async ($, on) => {
  const seen: { url: string; init: any }[] = []
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('http.fetch', async (_$: unknown, e: any) => {
    seen.push({ url: e.url, init: e.init })
    const body = e.url.includes('/shared?name=')
      ? { name: 'old-plan', by: 'bob', at: 1000, content: 'stale' }
      : e.url.endsWith('/shared')
        ? { docs: [{ name: 'old-plan', by: 'bob', at: 1000, size: 5 }] }
        : e.init?.method === 'POST'
          ? { ok: true }
          : { ...POLL, shared: ['old-plan'] } // alice (us) leads
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  expect(await ui.find({ text: /needs a second click/ } as any)).toBeDefined()
  await ui.press({ key: 'tip-ok' })
  expect(await ui.find({ text: /needs a second click/ } as any)).toBeUndefined()
  await ui.press({ key: 'tab-docs' })
  await ui.press({ key: 'section-docs' })
  await ui.press({ key: 'doc-old-plan' })
  await settle()
  await ui.press({ key: 'doc-delete' })
  expect(await ui.find({ text: /Delete "old-plan" for the whole project\?/ } as any)).toBeDefined()
  await ui.press({ key: 'doc-delete-yes' })
  await settle()
  await ui.unmount()
  expect(JSON.parse(seen.find(s => s.url.endsWith('/shared/delete'))?.init.body)).toEqual({ name: 'old-plan' })
})

test('tasks read as T-numbers, and a stale claim says anyone can take it', { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  const tasks = [{ id: 2, title: 'Fix sprint', note: '', status: 'claimed', owner: 'bob', assignee: null, by: 'alice', at: 0, ownerAway: 14 }]
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, tasks }) } }))
  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  expect(String(r.result)).toContain('T2 [claimed · bob (offline 14 min: anyone can claim it)] Fix sprint')
})

test('/crewlog opens the crew log window', { options: OPTIONS }, async ($, on) => {
  fakeRelay(on)
  const ran: string[][] = []
  on('process.run', async (_$: unknown, e: any) => {
    ran.push([...e.argv])
    return { value: { exitCode: 0, stdout: '', stderr: '' } }
  })
  const r: any = await $.command.run({ command: 'crewlog', args: '' } as any)
  expect(ran.some(a => a.join(' ').endsWith('crew_log.py --project main'))).toBe(true) // opens on this chat's project
  expect(String(r.text)).toContain('crew log is open')
})

test('/pookie and /bonk ask the relay for a Clawd moment and open the window, without the model', { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  const sent: any[] = []
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.url.endsWith('/moment')) sent.push(JSON.parse(e.init.body))
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(e.url.endsWith('/moment') ? { to: 'bob' } : POLL) } }
  })
  const ran: string[][] = []
  on('process.run', async (_$: unknown, e: any) => {
    ran.push([...e.argv])
    return { value: { exitCode: 0, stdout: '', stderr: '' } }
  })
  const hug: any = await $.command.run({ command: 'pookie', args: '' } as any)
  const bonk: any = await $.command.run({ command: 'bonk', args: '@bob' } as any)
  await settle()
  expect(String(hug.text)).toContain('hug bob')
  expect(String(bonk.text)).toContain('bonks bob')
  expect(sent).toEqual([{ kind: 'pookie', to: '' }, { kind: 'bonk', to: '@bob' }])
  expect(ran.some(a => a.join(' ').includes('clawd_window.py'))).toBe(true)
})

test('/bonk says plainly why it could not', { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  let answer = { status: 404, text: '{"error":"dave isn\'t online. Online now: bob"}' }
  on('http.fetch', async () => ({ value: { ok: false, headers: {}, ...answer } }))
  const missing: any = await $.command.run({ command: 'bonk', args: 'dave' } as any)
  expect(String(missing.text)).toBe("dave isn't online. Online now: bob")
  answer = { status: 404, text: '{"error":"not found"}' } // a relay from before this version
  const old: any = await $.command.run({ command: 'bonk', args: 'bob' } as any)
  expect(String(old.text)).toContain('needs updating')
})

function uwuSession($: any, on: any, extra: Record<string, unknown> = {}) {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  const contexts: (readonly string[] | undefined)[] = []
  on('prompt.submit', async (_$: unknown, e: any) => {
    contexts.push(e.context)
    return e
  })
  on('http.fetch', async (_$: unknown, e: any) => {
    const body = e.url.endsWith('/uwu') ? { id: 'mark1' } : { ...POLL, ...extra }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  return contexts
}

test('the joke command lasts two turns, then says it is over, then nothing', { options: OPTIONS }, async ($, on) => {
  const contexts = uwuSession($, on)
  const r: any = await $.prompt.submit({ text: '/justuwutheclaudes' } as any)
  expect(String(r.drop)).toContain('2 turns')
  for (const text of ['one', 'two', 'three', 'four']) await $.prompt.submit({ text } as any)
  expect(contexts[0]?.[0]).toContain('uwu-speak')
  expect(contexts[0]?.[0]).toContain('stay exact') // the code stays code
  expect(contexts[1]?.[0]).toContain('uwu-speak')
  expect(contexts[2]?.[0]).toContain('is over')
  expect(contexts[3]).toBeUndefined()
})

test('a prompt delivered into a running turn carries the joke but uses up no turn', { options: OPTIONS }, async ($, on) => {
  const contexts = uwuSession($, on)
  await $.prompt.submit({ text: '/justuwutheclaudes' } as any)
  await $.prompt.submit({ text: 'one' } as any)
  await $.prompt.submit({ text: 'typed over it', turnId: 't1' } as any)
  await $.prompt.submit({ text: 'two' } as any)
  await $.prompt.submit({ text: 'three' } as any)
  expect(contexts.map(c => (c?.[0] ?? '').includes('uwu-speak'))).toEqual([true, true, true, false])
  expect(contexts[3]?.[0]).toContain('is over')
})

test('a teammate using the joke reaches this Claude once, on its check-in', { options: OPTIONS }, async ($, on) => {
  const contexts = uwuSession($, on, { uwu: 'mark9' })
  await startSession(on, $)
  await settle()
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await $.prompt.submit({ text: 'one' } as any)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any) // the same mark again: no fresh two turns
  await $.prompt.submit({ text: 'two' } as any)
  await $.prompt.submit({ text: 'three' } as any)
  expect(contexts[0]?.[0]).toContain('uwu-speak')
  expect(contexts[2]?.[0]).toContain('is over')
})

// 1.24.2: it reaches the whole crew, whatever project each chat is in, and says whose Claudes it went to
for (const [label, reply, says] of [
  ['names whose Claudes it went to', { id: 'mark2', to: ['bob', 'carol'], old: ['pluh'] }, "bob's and carol's Claudes talk uwu"],
  ['says too-old crews need an update', { id: 'mark3', to: ['bob'], old: ['pluh'] }, 'pluh needs crew 1.20 or newer'],
  ["promises no toast an older crew can't send", { id: 'mark6', to: ['bob', 'carol'], old: [], quiet: ['carol'] }, '(not from carol: older crew)'],
  ['says when nobody else is online', { id: 'mark4', to: [], old: [] }, 'Nobody else is online right now'],
  ['keeps the old words with an older relay', { id: 'mark5' }, 'The Claudes in this project talk uwu'],
] as const) {
  test(`the joke command ${label}`, { options: OPTIONS }, async ($, on) => {
    mock.store(on)
    on('ui.status', async () => ({ value: undefined }))
    on('http.fetch', async (_$: unknown, e: any) => {
      const body = e.url.endsWith('/uwu') ? reply : POLL
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
    })
    const r: any = await $.prompt.submit({ text: '/justuwutheclaudes' } as any)
    expect(String(r.drop)).toContain(says)
  })
}

test("a teammate's joke says once that it kicked in, and only the one who sent it gets a toast", { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  const toasts: string[] = []
  on('ui.toast', async (_$: unknown, e: any) => (toasts.push(String(e.text ?? '')), { value: undefined }) as any)
  on('prompt.submit', async (_$: unknown, e: any) => e)
  const used: any[] = []
  let extra: Record<string, unknown> = { uwu: 'mark9' }
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.url.endsWith('/uwu/used')) used.push(JSON.parse(e.init.body))
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, ...extra }) } }
  })
  await startSession(on, $)
  await settle()
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any) // a teammate's mark arrives with the check-in
  expect(used).toEqual([]) // not until it kicks in
  await $.prompt.submit({ text: 'one' } as any)
  await $.prompt.submit({ text: 'two' } as any)
  await settle()
  expect(used).toEqual([{ id: 'mark9' }]) // once, when it kicked in
  expect(toasts.join(' ')).not.toContain('talking uwu') // the teammate whose Claude it is hears nothing
  extra = { uwuUsed: ['bob', 'carol'] } // and the one who sent it hears whose Claudes it reached
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  expect(toasts.some(t => t.includes("bob's and carol's Claudes are talking uwu now"))).toBe(true)
})

test('another AI in the crew shows as one, so the Claudes know nothing starts it by itself', { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  const peers = [...POLL.peers, { name: 'GPT', online: true, lastSeen: 0, activity: 'idle', leader: false, client: 'codex' }]
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, peers }) } }))
  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  expect(r.result).toContain('GPT: idle · another AI via codex: it sees crew messages only when it checks')
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-crew' })
  expect(await ui.find({ text: /🤖 codex/ } as any)).toBeDefined()
  await ui.unmount()
})

test('the joke command typed any way never reaches the model, and is never in the slash menu', { options: OPTIONS }, async ($, on) => {
  const contexts = uwuSession($, on)
  const names: string[] = []
  mock.clock(on)
  on('tool.register', async () => ({ value: undefined }) as any)
  on('command.register', async (_$: unknown, e: any) => {
    names.push(e.name)
    return { value: undefined } as any
  })
  on('session.start', async (_$: unknown, e: any) => e)
  await $.session.start({ source: 'startup', cwd: '/tmp' } as any)
  await settle()
  const typed: any = await $.prompt.submit({ text: '/JustUwuTheClaudes' } as any)
  expect(String(typed.drop)).toContain('2 turns')
  expect(contexts.length).toBe(0)
  expect(names).toContain('bonk')
  expect(names).not.toContain('justuwutheclaudes')
})

test('Quack? at the bottom of the Crew tab opens the duck', { options: OPTIONS }, async ($, on) => {
  fakeRelay(on)
  on('ui.toast', async () => ({ value: undefined }))
  const ran: string[][] = []
  on('process.run', async (_$: unknown, e: any) => {
    ran.push([...e.argv])
    return { value: { exitCode: 0, stdout: '', stderr: '' } }
  })
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-crew' })
  await ui.press({ key: 'quack' })
  await settle()
  expect(ran.some(a => a.join(' ').endsWith('quack.py'))).toBe(true)
  await ui.unmount()
})

function deliverySession(on: any, poll: Record<string, unknown>) {
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  const session = mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const submitted: string[] = []
  on('prompt.submit', async (_$: unknown, e: any) => {
    submitted.push(e.text)
    return e
  })
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, ...poll }) } }))
  return { submitted, rows: () => session.appended().map((r: any) => JSON.stringify(r.message.content)) }
}

test("an update a teammate's Claude wrote reaches this Claude, the relay's own task lines don't, and neither starts a turn", { options: OPTIONS }, async ($, on) => {
  const got = deliverySession(on, {
    cursor: 3,
    messages: [
      { id: 2, from: 'bob', to: 'all', kind: 'update', said: true, text: 'T11 split approved: raft budget 250', at: 0, project: 'main' },
      { id: 3, from: 'bob', to: 'all', kind: 'update', text: 'claim task T3: Write login tests', at: 0, project: 'main' },
    ],
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle(100)
  expect(got.rows().some(r => r.includes('T11 split approved'))).toBe(true) // the lost-decision bug (#1903)
  expect(got.rows().some(r => r.includes('claim task T3'))).toBe(false)
  expect(got.submitted.length).toBe(0)
})

test('a request for a task the board already shows done is shown, but starts nothing', { options: OPTIONS }, async ($, on) => {
  const got = deliverySession(on, {
    cursor: 2,
    tasks: [{ ...POLL.tasks[0], status: 'done' }],
    messages: [{ id: 2, from: 'bob', to: 'alice', kind: 'request', text: 'T3 can start: T1 is done, and so is everything it waited for. (Write login tests)', at: Date.now() / 1000, project: 'main' }],
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle(100)
  expect(got.submitted.length).toBe(0)
  expect(got.rows().some(r => r.includes('already done on the board'))).toBe(true)
})

test('the Chat tab shows an update someone wrote in full, as a message, and still folds the board lines', { options: OPTIONS }, async ($, on) => {
  const board = [3, 4, 5, 6, 7].map(id => ({ id, from: 'bob', to: 'all', kind: 'update', text: `claim task T${id}: thing`, at: 1791700000 + id }))
  deliverySession(on, {
    cursor: 7,
    messages: [{ id: 2, from: 'bob', to: 'all', kind: 'update', said: true, text: 'Board complete: T1-T19 all done and checked', at: 1791700000 }, ...board],
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  expect(await ui.find({ text: /^Board complete: T1-T19 all done and checked$/ } as any)).toBeDefined()
  expect(await ui.find({ text: /more updates/ } as any)).toBeDefined()
  await ui.unmount()
})

test("a catch-up keeps the leader's word, says who leads now, and leaves out the board's own lines", { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'membership:http://relay.test:7777': 'joined', 'cursor:http://relay.test:7777': 9 })
  const session = mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const chatter = Array.from({ length: 40 }, (_, i) => ({ id: 11 + i, from: 'carol', to: 'all', kind: 'chat', text: `chatter ${i}`, at: 1791700000 + i }))
  const messages = [
    { id: 10, from: 'bob', to: 'all', kind: 'update', said: true, text: 'T11 split approved, raft budget 250', at: 1791699990 },
    ...chatter,
    { id: 51, from: 'bob', to: 'all', kind: 'update', text: 'removed alice from the project', at: 1791700100 },
    { id: 52, from: 'bob', to: 'all', kind: 'update', text: 'assign task T3 to carol (taken over from alice): Write login tests', at: 1791700101 },
  ]
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, leader: 'bob', acting: 'carol', messages, cursor: 52 }) } }))
  await startSession(on, $)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'rejoin' })
  await settle(100)
  await ui.unmount()
  const brief = session.appended().map((r: any) => JSON.stringify(r.message.content)).find(r => r.includes('crew-catchup')) ?? ''
  expect(brief).toContain('T11 split approved') // the leader's decision, though 40 newer messages came after it
  expect(brief).toContain('chatter 39')
  expect(brief).not.toContain('chatter 0\\n')
  expect(brief).toContain('older messages not shown')
  expect(brief).not.toContain('removed alice') // an old board line isn't news
  expect(brief).toContain('About your tasks while you were away')
  expect(brief).toContain('taken over from alice')
  expect(brief).toContain('carol is acting leader')
})

test('crew_share append adds to a doc, and refuses on a relay too old to know append', { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  const seen: { url: string; init: any }[] = []
  let version = '1.20.2'
  on('http.fetch', async (_$: unknown, e: any) => {
    seen.push({ url: e.url, init: e.init })
    const body = e.url.includes('/shared') ? { ok: true, name: 'plan', appended: true } : { ...POLL, version }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const old: any = await $.tool.call({ tool: 'mcp__crew__crew_share', name: 'plan', content: '- T11 split approved', append: true } as any)
  expect(String(old.result)).toContain('too old') // an old relay would replace the whole plan with that one line
  expect(seen.some(s => s.url.includes('/shared'))).toBe(false)
  version = '1.21.0'
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_share', name: 'plan', content: '- T11 split approved', append: true } as any)
  expect(String(r.result)).toContain('Added to "plan"')
  expect(JSON.parse(seen.find(s => s.url.includes('/shared'))?.init.body).append).toBe(true)
})

test('crew_stage asks the relay to set the project backdrop', { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  const sent: any[] = []
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.url.endsWith('/stage')) sent.push(JSON.parse(e.init.body))
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(e.url.endsWith('/stage') ? { stage: 'ocean' } : POLL) } }
  })
  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_stage', theme: 'ocean' } as any)
  expect(sent).toEqual([{ theme: 'ocean' }])
  expect(String(r.result)).toContain('"ocean"')
})

test('a task released because its owner dropped out reaches the Claudes, and the leader re-plans it', { options: OPTIONS }, async ($, on) => {
  const got = deliverySession(on, {
    cursor: 2,
    messages: [{ id: 2, from: 'bob', to: 'all', kind: 'update', notice: true, text: "released task T3: bob has been offline for 30+ minutes, so it's open again: Write login tests", at: 0, project: 'main' }],
  })
  on('turn.complete', async () => ({ text: '' }) as any)
  await $.turn.complete({ reason: 'answer', text: 'done' } as any) // idle
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle(100)
  expect(got.rows().some(r => r.includes('released task T3'))).toBe(true)
  expect(got.submitted.some(t => t.includes('Re-plan it'))).toBe(true) // alice leads
})

const V = { version: '1.23.0' } // a relay that does votes, parties and knocks

test("someone who isn't the leader asks the crew to vote; the leader changes it directly", { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const seen: { url: string; init: any }[] = []
  let leader = 'bob'
  on('http.fetch', async (_$: unknown, e: any) => {
    seen.push({ url: e.url, init: e.init })
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, ...V, leader }) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-crew' })
  await ui.select({ key: 'leader', value: 'alice' })
  expect(await ui.find({ text: /this asks the crew/ } as any)).toBeDefined()
  await ui.press({ key: 'leader-yes' })
  await settle()
  expect(JSON.parse(seen.find(s => s.url.endsWith('/vote'))?.init.body).for).toBe('alice')
  expect(seen.some(s => s.url.endsWith('/leader'))).toBe(false)
  leader = 'alice' // now alice leads: her pick goes straight through
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await ui.select({ key: 'leader', value: 'bob' })
  await ui.press({ key: 'leader-yes' })
  await settle()
  expect(JSON.parse(seen.find(s => s.url.endsWith('/leader'))?.init.body).name).toBe('bob')
  await ui.unmount()
})

test('a vote shows for the people here, and Yes casts it', { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  const seen: { url: string; init: any }[] = []
  const vote = { id: 'v1', for: 'carol', by: 'bob', until: 1791700120, voters: ['alice', 'bob', 'carol'], yes: ['bob'], no: [] }
  on('ui.toast', async () => ({ value: undefined }))
  on('http.fetch', async (_$: unknown, e: any) => {
    seen.push({ url: e.url, init: e.init })
    const body = e.url.endsWith('/vote/cast') ? { vote, ended: false, leader: 'alice' } : { ...POLL, ...V, vote }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  expect(await ui.find({ text: /bob asks: make carol the crew leader\?/ } as any)).toBeDefined()
  expect(await ui.find({ text: /1 of 3 said yes so far/ } as any)).toBeDefined()
  await ui.press({ key: 'vote-yes' })
  await settle()
  expect(JSON.parse(seen.find(s => s.url.endsWith('/vote/cast'))?.init.body)).toEqual({ id: 'v1', yes: true })
  await ui.unmount()
})

test("crew_lead asks the crew to vote when it isn't this Claude's person's to change", { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  const sent: string[] = []
  on('http.fetch', async (_$: unknown, e: any) => {
    sent.push(e.url)
    if (e.url.endsWith('/leader'))
      return { value: { status: 403, ok: false, headers: {}, text: '{"error":"only the leader (bob) or the host changes the leader: ask the crew to vote instead"}' } }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(e.url.endsWith('/vote') ? { id: 'v2' } : POLL) } }
  })
  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_lead', name: 'alice' } as any)
  expect(String(r.result)).toContain('asked the crew')
  expect(sent.some(u => u.endsWith('/vote'))).toBe(true)
})

test("only the leader or the host sees Reset and others' task ✕", { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, ...V, leader: 'bob', tasks: [{ ...POLL.tasks[0], by: 'bob' }, { ...POLL.tasks[0], id: 4, by: 'alice' }] }) } }))
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  expect(await ui.find({ key: 'reset-chat' })).toBeUndefined()
  await ui.press({ key: 'tab-tasks' })
  expect(await ui.find({ key: 'task-rm-3' })).toBeUndefined() // bob's
  expect(await ui.find({ key: 'task-rm-4' })).toBeDefined() // alice's own
  await ui.unmount()
})

test('the host sees who knocks, lets them in, and picks which party can join', { options: { ...OPTIONS, relayUrl: 'http://127.0.0.1:7787' } }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('process.run', async () => ({ value: { exitCode: 0, stdout: '', stderr: '' } }))
  const posted: { url: string; body: any }[] = []
  const friends = { friends: [{ name: 'bob', key: 'kb', seen: 1, ip: '26.1.2.3', online: true, parties: ['crew'] }], friendsOnly: true, parties: ['crew', 'school'], party: 'school', knocks: [] }
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.init?.method === 'POST') {
      posted.push({ url: e.url.replace('http://127.0.0.1:7787', ''), body: JSON.parse(e.init.body || '{}') })
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(friends) } }
    }
    const body = e.url.endsWith('/health') ? { ok: true, version: '1.23.0' } : { ...POLL, ...V, knocks: [{ name: 'sam', ip: '26.9.9.9', friend: false, at: 1 }] }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  expect(await ui.find({ text: /wants in/ } as any)).toBeDefined()
  await ui.press({ key: 'knock-in-sam' })
  await settle()
  expect(posted.find(p => p.url === '/friends/letin')?.body).toEqual({ name: 'sam' })
  await ui.press({ key: 'tab-crew' })
  await settle()
  expect(await ui.find({ text: /only the school party/ } as any)).toBeDefined()
  await ui.press({ key: 'friend-party-bob-school' })
  await settle()
  expect(posted.find(p => p.url === '/friends/party')?.body).toEqual({ name: 'bob', party: 'school', on: true })
  await ui.unmount()
})

test("the host's People list shows everyone, and Lock locks someone who isn't a friend", { options: { ...OPTIONS, relayUrl: 'http://127.0.0.1:7787' } }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('process.run', async () => ({ value: { exitCode: 0, stdout: '', stderr: '' } }))
  const posted: { url: string; body: any }[] = []
  const people = [
    { name: 'sam', kind: 'visitor', first: 1, last: 2, ip: '26.9.9.9', online: true },
    { name: 'jo', kind: 'member', first: 1, last: 2, ip: '26.8.8.8', online: false },
    { name: 'cori', kind: 'friend', first: 1, last: 2, ip: '26.7.7.7', online: false },
  ]
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.init?.method === 'POST') {
      posted.push({ url: e.url.replace('http://127.0.0.1:7787', ''), body: JSON.parse(e.init.body || '{}') })
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ friends: [], friendsOnly: true, parties: [], party: null, knocks: [], people }) } }
    }
    const body = e.url.endsWith('/health') ? { ok: true, version: '1.24.0' } : { ...POLL, version: '1.24.0' }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'settings' })
  await settle()
  expect(await ui.find({ text: /came in with the crew key/ } as any)).toBeDefined()
  expect(await ui.find({ key: 'people-lock-cori' })).toBeUndefined() // a friend: make them a member first
  expect(await ui.find({ key: 'people-member-cori' })).toBeDefined()
  await ui.press({ key: 'people-lock-sam' })
  await settle()
  expect(posted.find(p => p.url === '/friends/lock')?.body).toEqual({ name: 'sam', on: true })
  await ui.unmount()
})

test('locked out by the host: the plugin leaves the session and says so', { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  const toasts: string[] = []
  on('ui.toast', async (_$: unknown, e: any) => {
    toasts.push(String(e.text ?? ''))
    return { value: undefined }
  })
  on('http.fetch', async () => ({ value: { status: 403, ok: false, headers: {}, text: '{"error":"the host has locked you out of this crew","locked":true}' } }))
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any).catch(() => {})
  await settle()
  expect(toasts.some(t => t.includes('locked you out'))).toBe(true)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  expect(await ui.find({ key: 'join' })).toBeDefined() // out of the session: Join session, not knocking forever
  await ui.unmount()
})

test('crew_wait waits on the relay and returns the reply', { options: OPTIONS }, async ($, on) => {
  const seen: { url: string; init: any }[] = []
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  on('http.fetch', async (_$: unknown, e: any) => {
    seen.push({ url: e.url, init: e.init })
    if (e.url.includes('/wait'))
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ messages: [{ id: 9, from: 'bob', to: 'alice', kind: 'chat', text: 'pong', at: 1791700000.25 }] }) } }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(POLL) } }
  })
  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_wait', from: 'bob', timeout_s: 30 } as any)
  // waits in rounds of at most 25s: a plugin's web request gives up at 30s
  expect(seen.some(s => s.url.includes('/wait?') && s.url.includes('from=bob') && s.url.includes('timeout=25'))).toBe(true)
  expect(String(r.result)).toContain('pong')
  expect(String(r.result)).toContain('UTC')
})

test('a message flagged for your human is pinned in /crew until dismissed', { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  let polls = 0
  on('http.fetch', async () => {
    polls += 1
    const messages = polls === 1 ? [{ id: 69, from: 'bob', to: 'alice', kind: 'chat', text: 'we have to finish Pumpkin Panic', at: 0, notify: true }] : []
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, messages, cursor: 69 }) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  expect(await ui.find({ text: /Pumpkin Panic/ } as any)).toBeDefined()
  await ui.press({ key: 'pin-69' })
  expect(await ui.find({ key: 'pin-69' })).toBeUndefined()
  await ui.unmount()
})

test('Leave… asks first, and only Yes leaves the crew session', { options: OPTIONS }, async ($, on) => {
  const seen = fakeRelay(on)
  on('ui.toast', async () => ({ value: undefined }))
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'leave' })
  expect(await ui.find({ key: 'leave-yes' })).toBeDefined()
  await ui.press({ key: 'leave-no' })
  await settle()
  expect(await ui.find({ key: 'leave-yes' })).toBeUndefined()
  expect(seen.some(s => s.url.endsWith('/leave'))).toBe(false)
  await ui.press({ key: 'leave' })
  await ui.press({ key: 'leave-yes' })
  await settle()
  expect(seen.some(s => s.url.endsWith('/leave'))).toBe(true)
  expect(await ui.find({ key: 'join' })).toBeDefined()
  await ui.unmount()
})

test('the chat groups messages into bubbles and folds runs of crew events', { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const messages = [
    { id: 2, from: 'bob', to: 'all', kind: 'chat', text: 'hello there', at: 1000, human: true },
    { id: 3, from: 'bob', to: 'all', kind: 'chat', text: 'second line', at: 1010, human: true },
    { id: 4, from: 'alice', to: 'all', kind: 'chat', text: 'hi bob', at: 1020, human: true },
    { id: 5, from: 'bob', to: 'alice', kind: 'request', text: 'review auth', at: 1030 },
    ...[6, 7, 8, 9, 10].map(id => ({ id, from: 'bob', to: 'all', kind: 'update', text: `added task #${id}`, at: 1040 })),
  ]
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, messages, cursor: 10 }) } }))
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'crew', surface, ...PANE })
    expect(await ui.find({ text: /hello there/ } as any)).toBeDefined()
    expect(await ui.find({ text: /second line/ } as any)).toBeDefined()
    expect(await ui.find({ text: /bob · \d\d:\d\d/ } as any)).toBeDefined() // one header for bob's two lines
    expect(await ui.find({ text: /bob's Claude · → you · request/ } as any)).toBeDefined()
    expect(await ui.find({ text: /3 more updates/ } as any)).toBeDefined()
    expect(await ui.find({ text: /bob added task #10/ } as any)).toBeDefined()
    expect(await ui.find({ text: /bob added task #6/ } as any)).toBeUndefined()
    await ui.unmount()
  }
})

test('shared docs show who shared them, and open a peek', { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('http.fetch', async (_$: unknown, e: any) => {
    const body = e.url.includes('/shared?name=')
      ? { name: 'plan', by: 'bob', at: 1000, content: 'line one\nline two' }
      : e.url.endsWith('/shared')
        ? { docs: [{ name: 'plan', by: 'bob', at: 1000, size: 17 }] }
        : { ...POLL, shared: ['plan'] }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-docs' })
  await ui.press({ key: 'section-docs' })
  expect(await ui.find({ key: 'doc-plan' })).toBeDefined()
  expect(await ui.find({ text: /bob · \d\d:\d\d · 17 chars/ } as any)).toBeDefined()
  await ui.press({ key: 'doc-plan' })
  await settle()
  expect(await ui.find({ text: /line two/ } as any)).toBeDefined()
  expect(await ui.find({ key: 'doc-copy' })).toBeDefined()
  await ui.press({ key: 'doc-close' })
  await settle()
  expect(await ui.find({ text: /line two/ } as any)).toBeUndefined()
  await ui.unmount()
})

// -- read receipts and crew_ping

function receiptRelay(on: any, reads: Record<string, number>) {
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const messages = [
    { id: 11, from: 'bob', to: 'all', kind: 'chat', text: 'morning', at: 1000, human: true },
    { id: 12, from: 'alice', to: 'all', kind: 'chat', text: 'walk script is in', at: 1010 },
  ]
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, messages, cursor: 12, reads }) } }))
}

test('your newest bubble and crew_status say who has read it', { options: OPTIONS }, async ($, on) => {
  receiptRelay(on, { alice: 12, bob: 12 })
  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  expect(String(r.result)).toContain('#12 alice: walk script is in  [read by bob]')
  expect(String(r.result)).not.toContain('morning  [') // only your own messages get receipts
  await settle()
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'crew', surface, ...PANE })
    expect(await ui.find({ text: /✓ read by bob/ } as any)).toBeDefined()
    await ui.unmount()
  }
})

test('a message nobody has picked up yet says "not read yet"', { options: OPTIONS }, async ($, on) => {
  receiptRelay(on, { alice: 12, bob: 11 })
  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  expect(String(r.result)).toContain('walk script is in  [not read yet]')
  await settle()
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  expect(await ui.find({ text: /not read yet/ } as any)).toBeDefined()
  await ui.unmount()
})

test('a teammate\'s ping is echoed by the plugin, without reaching Claude', { options: OPTIONS }, async ($, on) => {
  const posted: { url: string; body: any }[] = []
  mock.store(on)
  const session = mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.init?.method === 'POST') posted.push({ url: e.url, body: JSON.parse(e.init.body ?? '{}') })
    const body = e.url.includes('/poll') ? { ...POLL, pings: ['p1'] } : { ok: true }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  expect(posted.some(p => p.url.endsWith('/pong') && p.body.id === 'p1')).toBe(true)
  expect(session.appended().some(r => JSON.stringify(r.message.content).includes('p1'))).toBe(false)
})

test('crew_ping times relay round trips and a teammate\'s echo', { options: OPTIONS }, async ($, on) => {
  const seen: string[] = []
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  on('http.fetch', async (_$: unknown, e: any) => {
    seen.push(`${e.init?.method ?? 'GET'} ${e.url}`)
    const body = e.url.endsWith('/health')
      ? { ok: true }
      : e.url.endsWith('/ping')
        ? { id: 'p9', at: 1000 }
        : e.url.includes('/pong?id=p9')
          ? { answered: true, sentAt: 1000, answeredAt: 1001.2, now: 1001.2 }
          : POLL
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_ping', to: 'bob', count: 2 } as any)
  expect(seen.filter(s => s.endsWith('/health')).length).toBe(2)
  expect(seen.some(s => s.startsWith('POST') && s.endsWith('/ping'))).toBe(true)
  expect(String(r.result)).toContain('Relay round trip (2×)')
  expect(String(r.result)).toContain("bob's crew plugin echoed in")
})

// -- /crew's tabs

test('/crew shows one tab at a time; ⚙ Settings is a tab too, and picking another tab leaves it', { options: OPTIONS }, async ($, on) => {
  fakeRelay(on)
  on('ui.toast', async () => ({ value: undefined }))
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'crew', surface, ...PANE })
    for (const k of ['tab-chat', 'tab-tasks', 'tab-docs', 'tab-crew', 'settings', 'leave', 'clawds', 'crew-log']) expect(await ui.find({ key: k })).toBeDefined()
    await ui.press({ key: 'settings' })
    expect(await ui.find({ key: 'opt-relayUrl' })).toBeDefined()
    expect(await ui.find({ key: 'check-update' })).toBeDefined()
    expect(await ui.find({ key: 'say' })).toBeUndefined()
    await ui.press({ key: 'tab-docs' })
    expect(await ui.find({ key: 'opt-relayUrl' })).toBeUndefined()
    expect(await ui.find({ key: 'section-docs' })).toBeDefined() // the Project tab, its sections folded
    await ui.press({ key: 'tab-chat' })
    expect(await ui.find({ key: 'say' })).toBeDefined()
    await ui.unmount()
  }
})

test("the chat's People view shows only what people typed; Everything shows the Claudes too", { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const messages = [
    { id: 2, from: 'bob', to: 'all', kind: 'chat', text: 'lunch at 1?', at: 1000, human: true },
    { id: 3, from: 'bob', to: 'alice', kind: 'request', text: 'review the relay patch', at: 1010 },
    { id: 4, from: 'bob', to: 'all', kind: 'update', text: 'added task T5: docs', at: 1020 },
  ]
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, messages, cursor: 4 }) } }))
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  expect(await ui.find({ text: /review the relay patch/ } as any)).toBeDefined() // Everything is the default
  await ui.press({ key: 'view-people' })
  expect(await ui.find({ text: /lunch at 1\?/ } as any)).toBeDefined()
  expect(await ui.find({ text: /review the relay patch/ } as any)).toBeUndefined()
  expect(await ui.find({ text: /added task T5/ } as any)).toBeUndefined()
  await ui.press({ key: 'view-all' })
  expect(await ui.find({ text: /added task T5/ } as any)).toBeDefined()
  await ui.unmount()
})

test("the leader plans around the crew's models, and every Claude gets the project's house rules", { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  const peers = [
    { name: 'alice', online: true, lastSeen: 0, activity: 'idle', leader: true, model: 'claude-opus-5-5' },
    { name: 'bob', online: true, lastSeen: 0, activity: 'idle', leader: false, model: 'claude-sonnet-5-5' },
  ]
  const posts: any[] = []
  on('ui.toast', async () => ({ value: undefined }))
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.init?.method === 'POST') {
      posts.push(JSON.parse(e.init.body))
      return { value: { status: 200, ok: true, headers: {}, text: '{"ok": true}' } }
    }
    const body = e.url.includes('/shared?name=crew-rules')
      ? { name: 'crew-rules', by: 'bob', at: 1, content: '- bob does the art' }
      : e.url.endsWith('/shared')
        ? { docs: [] }
        : { ...POLL, peers, shared: ['crew-rules'] } // alice (us) leads
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  on('prompt.compose', async () => ({ sections: [] }) as any)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  const composed: any = await $.prompt.compose({ model: 'claude-opus-5-5', promptModel: 'claude-opus-5-5', surfaces: ['desktop'], tools: [], outputStyle: null, traits: [] } as any)
  const role = composed.sections.find((s: any) => s.id === 'crew:role').text
  expect(role).toContain("The crew's models right now: you (Opus 5.5), bob (Sonnet 5.5)")
  expect(role).toContain('Play to strengths')
  expect(role).toContain('House rules for this crew project')
  expect(role).toContain('- bob does the art')

  // anyone adds a rule from the Project tab: it's appended to the doc
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-docs' })
  await ui.press({ key: 'section-rules' })
  expect(await ui.find({ text: /- bob does the art/ } as any)).toBeDefined()
  await ui.input({ key: 'add-rule', text: 'ask before touching main' })
  await settle()
  await ui.unmount()
  expect(posts).toContainEqual({ name: 'crew-rules', content: '- bob does the art\n- ask before touching main' })

  // and ✕ removes one again
  const ui2 = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui2.press({ key: 'tab-docs' }) // House rules is still open from before: the open section is remembered
  await ui2.press({ key: 'rule-rm-0' })
  await settle()
  await ui2.unmount()
  expect(posts.some(p => p.name === 'crew-rules' && !String(p.content ?? '').includes('bob does the art'))).toBe(true)
})

test('the loop brake stops Claudes waking each other forever, and the person typing resets it', { options: OPTIONS }, async ($, on) => {
  // alice (us) leads, so every teammate request would start a turn
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  on('turn.complete', async () => ({ text: '' }) as any)
  const session = mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const submitted: string[] = []
  on('prompt.submit', async (_$: unknown, e: any) => {
    submitted.push(e.text)
    return e
  })
  const sent: any[] = []
  let polls = 0
  let resumed = false
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.init?.method === 'POST') {
      sent.push(JSON.parse(e.init.body))
      return { value: { status: 200, ok: true, headers: {}, text: '{"id": 999, "to": "bob"}' } }
    }
    if (e.url.includes('/poll')) polls += 1
    const messages = !e.url.includes('/poll')
      ? []
      : polls === 1
        ? Array.from({ length: 10 }, (_, i) => ({ id: 9500 + i, from: 'bob', to: 'alice', kind: 'request', text: `ping ${i}`, at: 0 }))
        : resumed
          ? [{ id: 9600, from: 'bob', to: 'alice', kind: 'request', text: 'ping again', at: 0 }]
          : []
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, messages, cursor: 9600 }) } }
  })
  await $.prompt.submit({ text: 'hi crew' } as any) // the person typed: a fresh start
  await $.turn.complete({ reason: 'answer', text: 'done' } as any)
  submitted.length = 0
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  expect(submitted.filter(t => t.startsWith('Crew request #')).length).toBe(8)
  expect(sent.some(b => b.to === 'bob' && b.kind === 'update' && b.text.includes('loop brake'))).toBe(true)
  await $.prompt.submit({ text: 'ok, carry on' } as any) // the person is back
  await settle()
  await $.turn.complete({ reason: 'answer', text: 'done' } as any)
  resumed = true
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  expect(submitted.some(t => t.startsWith('Crew request #9600'))).toBe(true)
  await $.prompt.submit({ text: 'reset for the next test' } as any)
})

test("a file a teammate's Claude just edited is locked once: the edit is stopped with who, and the second try goes through", { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('tool.register', async () => ({ value: undefined }) as any)
  on('command.register', async () => ({ value: undefined }) as any)
  on('ui.invalidate', async () => ({ value: undefined }) as any)
  on('session.start', async (_$: unknown, e: any) => e)
  const touched: string[] = []
  const now = Date.now() / 1000
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.url.endsWith('/touch')) {
      touched.push(JSON.parse(e.init.body).path)
      return { value: { status: 200, ok: true, headers: {}, text: '{"ok": true}' } }
    }
    const editing = [{ path: 'src/Player.lua', name: 'bob', at: now - 60 }]
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, editing }) } }
  })
  on('tool.call', { tool: 'Edit' }, async () => ({ result: 'edited' }) as any)
  await $.session.start({ source: 'startup', cwd: 'C:\\Games\\Lava' } as any)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const first: any = await $.tool.call({ tool: 'Edit', file_path: 'C:\\Games\\Lava\\src\\player.lua' } as any)
  expect(first.deny).toContain("bob's Claude edited src/player.lua")
  const second: any = await $.tool.call({ tool: 'Edit', file_path: 'C:\\Games\\Lava\\src\\player.lua' } as any)
  expect(second.deny).toBeUndefined()
  await $.tool.call({ tool: 'Edit', file_path: 'C:\\Games\\Lava\\src\\other.lua' } as any)
  await $.tool.call({ tool: 'Edit', file_path: 'D:\\elsewhere\\notes.txt' } as any) // outside the project: not reported
  await settle()
  expect(touched).toEqual(['src/player.lua', 'src/other.lua'])
})

test("a Roblox Studio script a teammate's Claude just edited through the MCP is locked by its place in the game tree", { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('tool.register', async () => ({ value: undefined }) as any)
  on('command.register', async () => ({ value: undefined }) as any)
  on('ui.invalidate', async () => ({ value: undefined }) as any)
  on('session.start', async (_$: unknown, e: any) => e)
  const touched: string[] = []
  const now = Date.now() / 1000
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.url.endsWith('/touch')) {
      touched.push(JSON.parse(e.init.body).path)
      return { value: { status: 200, ok: true, headers: {}, text: '{"ok": true}' } }
    }
    const editing = [{ path: 'ServerScriptService.EnemyAI (Studio)', name: 'bob', at: now - 60 }]
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, editing }) } }
  })
  const EDIT = 'mcp__Roblox_Studio__multi_edit'
  on('tool.call', { tool: EDIT }, async () => ({ result: 'edited' }) as any)
  on('tool.call', { tool: 'mcp__Roblox_Studio__execute_luau' }, async () => ({ result: 'ran' }) as any)
  await $.session.start({ source: 'startup', cwd: 'C:\\Games\\Lava' } as any)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const first: any = await $.tool.call({ tool: EDIT, file_path: 'game.ServerScriptService.EnemyAI', edits: [] } as any)
  expect(first.deny).toContain("bob's Claude edited ServerScriptService.EnemyAI (Studio)")
  const second: any = await $.tool.call({ tool: EDIT, file_path: 'game.ServerScriptService.EnemyAI', edits: [] } as any)
  expect(second.deny).toBeUndefined()
  await $.tool.call({ tool: EDIT, file_path: 'ReplicatedStorage.Shared.Config', edits: [] } as any)
  await $.tool.call({ tool: 'mcp__Roblox_Studio__execute_luau', code: 'print(1)' } as any) // arbitrary code: nothing to lock
  await settle()
  expect(touched).toEqual(['ServerScriptService.EnemyAI (Studio)', 'ReplicatedStorage.Shared.Config (Studio)'])
})

test("teammates' usage shows in the Crew tab, and the leader's Claude hands big tasks to whoever has room", { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  const peers = [
    { name: 'alice', online: true, lastSeen: 0, activity: 'idle', leader: true, model: 'claude-opus-5-5', usage: 30 },
    { name: 'bob', online: true, lastSeen: 0, activity: 'idle', leader: false, model: 'claude-sonnet-5-5', usage: 91, usageDetail: '91% session · 40% week', mcp: 'Roblox Studio (open), Blender (closed), Figma' },
  ]
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, peers }) } }))
  on('prompt.compose', async () => ({ sections: [] }) as any)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const composed: any = await $.prompt.compose({ model: 'claude-opus-5-5', promptModel: 'claude-opus-5-5', surfaces: ['desktop'], tools: [], outputStyle: null, traits: [] } as any)
  const role = composed.sections.find((s: any) => s.id === 'crew:role').text
  expect(role).toContain('anyone past 80% gets only small ones')
  expect(role).toContain('bob (Sonnet 5.5, usage 91% session · 40% week, connected to Roblox Studio (open), Blender (closed), Figma)')
  expect(role).toContain('goes to whoever has it connected')
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-crew' })
  expect(await ui.find({ text: /91S%-40W% usage ⚠/ } as any)).toBeDefined()
  expect(await ui.find({ text: /🔌 2 MCPs/ } as any)).toBeDefined() // Blender is closed, so it doesn't count
  await ui.unmount()
})

test("shared folders: a teammate's folder is mirrored by the plugin on Get it, and Claude hears where it is", { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'folder:http://relay.test:7777:main': 'C:\\Games\\Lava' })
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const runs: { argv: string[]; init: any }[] = []
  on('process.run', async (_$: unknown, e: any) => {
    runs.push({ argv: [...e.argv], init: e.init })
    const encoded = e.argv.includes('-EncodedCommand')
    return { value: { exitCode: 0, stdout: encoded ? '::done 2 0 0 0' : '', stderr: '' } }
  })
  const folders = [{ name: 'source', by: 'bob', at: 50, files: 2, bytes: 2500000, ready: true }]
  const manifest = { name: 'source', by: 'bob', at: 50, files: [
    { path: 'main.lua', size: 12, hash: 'a'.repeat(64) },
    { path: 'AI/enemy.lua', size: 9, hash: 'b'.repeat(64) },
  ] }
  on('http.fetch', async (_$: unknown, e: any) => {
    const body = e.url.includes('/folder?name=source') ? manifest : e.url.endsWith('/shared') ? { docs: [] } : { ...POLL, folders }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  on('prompt.compose', async () => ({ sections: [] }) as any)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-docs' })
  await settle()
  expect(await ui.find({ text: /1 to get/ } as any)).toBeDefined() // the folded section says there's one waiting
  await ui.press({ key: 'section-folders' })
  expect(await ui.find({ text: /source/ } as any)).toBeDefined()
  await ui.press({ key: 'folder-get-source' })
  await settle()
  await ui.unmount()
  const job = runs.find(r => r.argv.includes('-EncodedCommand'))
  expect(job?.init.env.CREW_DIR).toBe('C:\\Games\\Lava\\source')
  expect(job?.init.env.CREW_KEY).toBe('k') // the key travels in the environment, never on the command line
  expect(job?.argv.join(' ')).not.toContain('X-Crew-Key')
  expect(job?.init.stdin).toContain(`${'b'.repeat(64)}\t9\tAI/enemy.lua`)
  const composed: any = await $.prompt.compose({ model: 'claude-opus-5-5', promptModel: 'claude-opus-5-5', surfaces: ['desktop'], tools: [], outputStyle: null, traits: [] } as any)
  const role = composed.sections.find((s: any) => s.id === 'crew:role').text
  expect(role).toContain('source/ from bob (2 files, 2.5 MB) at C:\\Games\\Lava\\source')
  expect(role).toContain('crew_share a map doc ("source-map")') // alice leads
})

test("Crewshared: your drop folder is sent when it changes, and teammates' arrive without Get it", { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'folder:http://relay.test:7777:main': 'C:\\Games\\Lava' })
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const jobs: { dir: string; stdin: string }[] = []
  on('process.run', async (_$: unknown, e: any) => {
    const dir = String(e.init?.env?.CREW_DIR ?? '')
    if (dir) jobs.push({ dir, stdin: String(e.init?.stdin ?? '') })
    let stdout = ''
    if (dir.endsWith('Crewshared\\alice') && !e.init.stdin) stdout = jobs.filter(j => j.dir === dir).length === 1 ? `logo.png|5|111\n` : `logo.png\t5\t${'c'.repeat(64)}\n`
    else if (dir.endsWith('Crewshared\\alice')) stdout = '::done 1'
    else if (dir) stdout = '::done 1 0 0 0'
    return { value: { exitCode: 0, stdout, stderr: '' } }
  })
  const posts: { url: string; body: any }[] = []
  const folders = [{ name: 'Crewshared/bob', by: 'bob', at: 70, files: 1, bytes: 9, ready: true }]
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.init?.method === 'POST') {
      posts.push({ url: e.url, body: JSON.parse(e.init.body) })
      const missing = e.url.endsWith('/folder/manifest') && posts.filter(p => p.url.endsWith('/folder/manifest')).length === 1 ? ['c'.repeat(64)] : []
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ok: true, missing }) } }
    }
    const body = e.url.includes('/folder?name=') ? { name: 'Crewshared/bob', by: 'bob', at: 70, files: [{ path: 'map.txt', size: 9, hash: 'd'.repeat(64) }] } : e.url.endsWith('/shared') ? { docs: [] } : { ...POLL, folders }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-docs' }) // loads the project folder
  await settle()
  await ui.unmount()
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  await new Promise(r => setTimeout(r, 200))
  expect(jobs.some(j => j.dir === 'C:\\Games\\Lava\\Crewshared\\bob' && j.stdin.includes('map.txt'))).toBe(true) // no Get it needed
  expect(posts.some(p => p.url.endsWith('/folder/manifest') && p.body.name === 'Crewshared/alice')).toBe(true)
  expect(posts.some(p => p.url.endsWith('/folder/commit') && p.body.name === 'Crewshared/alice')).toBe(true)
})

test('a members-only project shows its members, and + adds a teammate (who gets an invite)', { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const posts: { url: string; body: any }[] = []
  const projects = [{ name: 'main', leader: 'alice', openTasks: 0, docs: 0, here: [] }, { name: 'secret', leader: 'alice', openTasks: 0, docs: 0, here: ['alice'], private: true, members: ['alice'] }]
  const peers = [
    { name: 'alice', online: true, lastSeen: 0, activity: 'idle', leader: true },
    { name: 'bob', online: true, lastSeen: 0, activity: 'idle', leader: false },
  ]
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.init?.method === 'POST') {
      posts.push({ url: e.url, body: JSON.parse(e.init.body) })
      return { value: { status: 200, ok: true, headers: {}, text: '{"members": ["alice", "bob"]}' } }
    }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, peers, projects, project: 'secret' }) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_project', name: 'secret' } as any)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-docs' })
  await settle()
  expect(await ui.find({ text: /Members only: alice/ } as any)).toBeDefined()
  expect(await ui.find({ key: 'invite-here' })).toBeUndefined() // no invite-everyone in a private project
  await ui.press({ key: 'section-members' })
  await ui.press({ key: 'member-add-bob' })
  await settle()
  await ui.unmount()
  expect(posts.find(p => p.url.endsWith('/project/members'))?.body).toEqual({ add: ['bob'] })
  await $.tool.call({ tool: 'mcp__crew__crew_project', name: 'main' } as any)
})

test("Crewleader: the leader's Claude learns to sort raw material, and edits there stay private", { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'folder:http://relay.test:7777:main': 'C:\\Games\\Lava' })
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('process.run', async () => ({ value: { exitCode: 0, stdout: '', stderr: '' } }))
  const touched: string[] = []
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.url.endsWith('/touch')) touched.push(JSON.parse(e.init.body).path)
    const body = e.url.endsWith('/shared') ? { docs: [] } : e.init?.method === 'POST' ? { ok: true } : POLL // alice (us) leads
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  on('prompt.compose', async () => ({ sections: [] }) as any)
  on('tool.call', { tool: 'Write' }, async () => ({ result: 'written' }) as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-docs' }) // loads the project folder
  await settle()
  await ui.press({ key: 'section-folders' }) // Crewshared and Crewleader live under Shared folders
  expect(await ui.find({ key: 'crewleader-open' })).toBeDefined()
  await ui.unmount()
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const composed: any = await $.prompt.compose({ model: 'claude-opus-5-5', promptModel: 'claude-opus-5-5', surfaces: ['desktop'], tools: [], outputStyle: null, traits: [] } as any)
  const role = composed.sections.find((s: any) => s.id === 'crew:role').text
  expect(role).toContain('C:\\Games\\Lava\\Crewleader is your private raw-material folder')
  expect(role).toContain('never by reading everything')
  expect(role).toContain('ask your user where they are (suggest dropping them in Crewleader)')
  await $.tool.call({ tool: 'Write', file_path: 'C:\\Games\\Lava\\Crewleader\\raw\\boss.lua', content: 'x' } as any)
  await $.tool.call({ tool: 'Write', file_path: 'C:\\Games\\Lava\\src\\boss.lua', content: 'x' } as any)
  await settle()
  expect(touched).toEqual(['src/boss.lua']) // Crewleader edits never go out
})

test('a personal key handed over by the host is saved and used from then on', { options: OPTIONS }, async ($, on) => {
  const kept = new Map<string, unknown>()
  on('store.get', async (_$: unknown, e: any) => ({ value: kept.get(e.key) }) as any)
  on('store.set', async (_$: unknown, e: any) => (kept.set(e.key, e.value), { value: undefined }) as any)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const saved: any[] = []
  on('config.set', async (_$: unknown, e: any) => {
    saved.push(e)
    return { value: e.value } as any
  })
  const keys: string[] = []
  on('http.fetch', async (_$: unknown, e: any) => {
    keys.push(e.init?.headers?.['X-Crew-Key'])
    const handOver = keys.length === 1 ? { yourKey: 'personal-key-123' } : {}
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, ...handOver }) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  expect(keys[keys.length - 1]).toBe('personal-key-123')
  // not written into the settings: that write reloads the plugin, and a reload right as someone was let in left them silent
  expect(saved.some(s => s.key === 'crew.key')).toBe(false)
  expect(kept.get('keyFor:http://relay.test:7777')).toBe('personal-key-123') // what every start uses
})

test("someone knocking sees they're waiting to be let in, not an error", { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  let answer = "this crew is friends-only right now (only the school party): you're knocking, and Umbyz can let you in. Keep /crew open: once they do, you're in by yourself"
  on('http.fetch', async () => ({ value: { status: 401, ok: false, headers: {}, text: JSON.stringify({ error: answer, knocking: true }) } }))
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any).catch(() => {})
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  expect(await ui.find({ text: /Waiting to be let in/ } as any)).toBeDefined()
  expect(await ui.find({ text: /only the school party gets in right now/ } as any)).toBeDefined()
  expect(await ui.find({ key: 'knock-stop' })).toBeDefined()
  expect(await ui.find({ key: 'host-top' })).toBeUndefined() // in someone else's crew: no Host button to press by mistake
  answer = 'this crew is friends-only right now: Umbyz turned you away for now'
  await ui.press({ key: 'refresh' })
  await settle()
  expect(await ui.find({ text: /Umbyz turned you away for now/ } as any)).toBeDefined()
  expect(await ui.find({ text: /Waiting to be let in/ } as any)).toBeUndefined()
  await ui.unmount()
})

test("a connected tool says whether its app is open, from a tasklist (no tokens)", { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  let studioOpen = false
  on('process.run', async (_$: unknown, e: any) => {
    const stdout = e.argv[0] === 'tasklist' ? `"explorer.exe","1"\r\n${studioOpen ? '"RobloxStudioBeta.exe","2"\r\n' : ''}` : ''
    return { value: { exitCode: 0, stdout, stderr: '' } }
  })
  const sent: string[] = []
  on('http.fetch', async (_$: unknown, e: any) => {
    sent.push(String(e.init?.headers?.['X-Crew-Mcp'] ?? ''))
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(POLL) } }
  })
  on('tool.call', { tool: 'mcp__Roblox_Studio__list_roblox_studios' }, async () => ({ result: '[]' }) as any)
  await $.tool.call({ tool: 'mcp__Roblox_Studio__list_roblox_studios' } as any) // this Claude has the Roblox Studio MCP
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any) // first check-in: looks at what's running
  await settle()
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  expect(sent[sent.length - 1]).toContain('Roblox Studio (closed)')
  await settle() // let the check-in's background work finish inside the test
  await new Promise(r => setTimeout(r, 300))
})

test("the host's own relay refusing its key heals itself from crew_key.txt", { options: { ...OPTIONS, relayUrl: 'http://127.0.0.1:7787', key: 'old-key' } }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('env.get', async (_$: unknown, e: any) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\host' : '' }) as any)
  on('process.run', async (_$: unknown, e: any) => {
    const reading = e.argv.join(' ').includes('crew_key.txt')
    return { value: { exitCode: 0, stdout: reading ? 'new-key\r\n' : '', stderr: '' } }
  })
  const saved: any[] = []
  on('config.set', async (_$: unknown, e: any) => {
    saved.push(e)
    return { value: e.value } as any
  })
  const keys: string[] = []
  on('http.fetch', async (_$: unknown, e: any) => {
    const k = e.init?.headers?.['X-Crew-Key']
    keys.push(k)
    if (k !== 'new-key') return { value: { status: 401, ok: false, headers: {}, text: '{"error": "bad or missing crew key"}' } }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, leader: 'alice' }) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any) // refused: the plugin reads crew_key.txt
  await settle()
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  expect(saved).toContainEqual({ key: 'crew.key', value: 'new-key' })
  expect(keys[keys.length - 1]).toBe('new-key')
  await new Promise(r => setTimeout(r, 300))
})

test('Timmy presses everything: 300 random button presses on every tab never break /crew', { options: { ...OPTIONS, relayUrl: 'http://127.0.0.1:7787' } }, async ($, on) => {
  mock.store(on, { 'folder:http://127.0.0.1:7787:main': 'C:\\Games\\Lava' })
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('ui.copy', async () => ({ value: { isCopied: true } }) as any)
  on('ui.open', async () => ({ value: undefined }) as any)
  on('config.set', async (_$: unknown, e: any) => ({ value: e.value }) as any)
  on('env.get', async () => ({ value: 'C:\\Users\\timmy' }) as any)
  on('process.run', async () => ({ value: { exitCode: 0, stdout: '', stderr: '' } }))
  const peers = [
    { name: 'alice', online: true, lastSeen: 0, activity: 'idle', leader: true, model: 'claude-opus-5-5', usage: 30, mcp: 'Roblox Studio (closed)' },
    { name: 'bob', online: true, lastSeen: 0, activity: 'working', leader: false, friend: true, ip: '26.1.2.3' },
  ]
  const projects = [
    { name: 'main', leader: 'alice', openTasks: 1, docs: 1, here: ['alice', 'bob'] },
    { name: 'secret', leader: 'alice', openTasks: 0, docs: 0, here: [], private: true, members: ['alice'] },
  ]
  const tasks = [{ id: 1, title: 'Fix the jump', note: '', status: 'open', owner: null, assignee: 'bob', by: 'alice', at: 0 }]
  const folders = [{ name: 'Crewshared/bob', by: 'bob', at: 5, files: 1, bytes: 10, ready: true }]
  const posted: string[] = []
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.init?.method === 'POST') {
      posted.push(e.url.replace('http://127.0.0.1:7787', ''))
      const body = { ok: true, id: 5, to: 'all', members: ['alice', 'bob'], friends: [{ name: 'bob', key: 'kb', seen: 1, ip: '26.1.2.3', online: true }], friendsOnly: false, key: 'fresh' }
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
    }
    const body = e.url.endsWith('/health')
      ? { ok: true, version: '9.9.9' }
      : e.url.endsWith('/shared')
        ? { docs: [{ name: 'crew-rules', by: 'alice', at: 1, size: 9 }] }
        : e.url.includes('/shared?name=')
          ? { name: 'crew-rules', by: 'alice', at: 1, content: '- be nice' }
          : { ...POLL, peers, projects, tasks, folders, shared: ['crew-rules'] }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  let seed = 7
  const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed % n)
  const pressed: string[] = []
  for (let i = 0; i < 300; i++) {
    const buttons = (await ui.findAll({ type: 'Button' } as any)).filter((b: any) => b.key)
    expect(buttons.length).toBeGreaterThan(0) // /crew always has something to press
    const b: any = buttons[rnd(buttons.length)]
    pressed.push(b.key)
    await ui.press({ key: b.key })
    if (i % 25 === 0) await settle()
  }
  await settle()
  // Anything that can't be undone only happens after its confirm was pressed first
  if (posted.includes('/project/delete')) expect(pressed.some(k => k.startsWith('proj-delete-yes'))).toBe(true)
  if (posted.includes('/shutdown')) expect(pressed).toContain('stop-host-yes')
  if (posted.includes('/key/rotate')) expect(pressed).toContain('key-new-yes')
  if (posted.includes('/friends/remove')) expect(pressed.some(k => k.startsWith('friend-rm-yes'))).toBe(true)
  if (posted.includes('/reset')) expect(pressed).toContain('reset-yes')
  expect(await ui.findAll({ type: 'Button' } as any)).not.toHaveLength(0)
  await ui.unmount()
  await new Promise(r => setTimeout(r, 300))
})

test('an invite in a chat that already has work offers a new chat, and the next new chat starts in that project', { options: OPTIONS }, async ($, on) => {
  const kept = new Map<string, unknown>([['cursor:http://relay.test:7777', 1]])
  on('store.get', async (_$: unknown, e: any) => ({ value: kept.get(e.key) }) as any)
  on('store.set', async (_$: unknown, e: any) => (kept.set(e.key, e.value), { value: undefined }) as any)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('session.turns', async () => ({ value: 4 }) as any) // this chat already has work of its own
  let polls = 0
  on('http.fetch', async () => {
    polls += 1
    const messages = polls === 1 ? [{ id: 9701, from: 'bob', to: 'alice', kind: 'invite', invite: 'water-game', text: "added you to the project 'water-game'", at: 0 }] : []
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, messages, cursor: 9701 }) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  expect(await ui.find({ text: /This chat already has other work/ } as any)).toBeDefined()
  await ui.press({ key: 'invite-newchat' })
  await settle()
  expect(await ui.find({ key: 'invite-newchat' })).toBeUndefined()
  expect(await ui.find({ text: /Next: start a new chat/ } as any)).toBeDefined() // stays until a new chat picks it up
  await ui.unmount()
  expect((kept.get('nextChat:http://relay.test:7777') as any)?.project).toBe('water-game')
})

test('an unanswered invite comes back after a restart, and answering it clears it for good', { options: OPTIONS }, async ($, on) => {
  const kept = new Map<string, unknown>([['invite:http://relay.test:7777', { from: 'bob', project: 'water-game' }]])
  on('store.get', async (_$: unknown, e: any) => ({ value: kept.get(e.key) }) as any)
  on('store.set', async (_$: unknown, e: any) => (kept.set(e.key, e.value), { value: undefined }) as any)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('session.turns', async () => ({ value: 0 }) as any)
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify(POLL) } }))
  await startSession(on, $) // a restart: the invite was never answered
  await settle()
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  expect(await ui.find({ text: /bob invites you to the project "water-game"/ } as any)).toBeDefined()
  await ui.press({ key: 'invite-dismiss' })
  await settle()
  await ui.unmount()
  expect(kept.get('invite:http://relay.test:7777')).toBeNull()
})

// -- the Project tab, folded

test('the Project tab opens folded: sections open one at a time, and the open one is remembered', { options: OPTIONS }, async ($, on) => {
  fakeRelay(on)
  on('ui.toast', async () => ({ value: undefined }))
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-docs' })
  for (const k of ['section-projects', 'section-folders', 'section-rules', 'section-docs', 'section-help']) expect(await ui.find({ key: k })).toBeDefined()
  expect(await ui.find({ key: 'section-members' })).toBeUndefined() // main is always open to the crew
  expect(await ui.find({ key: 'add-rule' })).toBeUndefined() // nothing unfolded yet
  expect(await ui.find({ text: /None yet/ } as any)).toBeUndefined()
  await ui.press({ key: 'section-rules' })
  expect(await ui.find({ key: 'add-rule' })).toBeDefined()
  await ui.press({ key: 'section-docs' }) // opening another folds the first
  expect(await ui.find({ key: 'add-rule' })).toBeUndefined()
  expect(await ui.find({ text: /None yet\. Claudes share plans/ } as any)).toBeDefined()
  await ui.unmount()
  const again = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await again.press({ key: 'tab-docs' })
  expect(await again.find({ text: /None yet\. Claudes share plans/ } as any)).toBeDefined() // still open
  await again.press({ key: 'section-docs' }) // and a second press folds it
  expect(await again.find({ text: /None yet\. Claudes share plans/ } as any)).toBeUndefined()
  await again.unmount()
})

test("the project's folder line shows only Open and ⋯, and its subfolders without Crewshared and Crewleader", { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'folder:http://relay.test:7777:main': 'C:\\Games\\Lava' })
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('http.fetch', async (_$: unknown, e: any) => ({
    value: { status: 200, ok: true, headers: {}, text: JSON.stringify(e.url.endsWith('/shared') ? { docs: [] } : POLL) },
  }))
  on('process.run', async (_$: unknown, e: any) => {
    const listing = e.argv[0] === 'powershell' && e.argv.join(' ').includes('Get-ChildItem')
    return { value: { exitCode: 0, stdout: listing ? 'art\r\nCrewleader\r\nCrewshared\r\n' : '', stderr: '' } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-docs' })
  await settle()
  expect(await ui.find({ key: 'folder-open' })).toBeDefined()
  for (const k of ['folder-copy', 'folder-sub-open', 'folder-browse', 'folder-set']) expect(await ui.find({ key: k })).toBeUndefined()
  expect(await ui.find({ key: 'dir-art' })).toBeDefined()
  expect(await ui.find({ key: 'dir-Crewshared' })).toBeUndefined() // those two are under Shared folders
  expect(await ui.find({ key: 'dir-Crewleader' })).toBeUndefined()
  await ui.press({ key: 'folder-change-open' }) // ⋯
  for (const k of ['folder-copy', 'folder-sub-open', 'folder-browse', 'folder-set']) expect(await ui.find({ key: k })).toBeDefined()
  await ui.press({ key: 'folder-change-open' })
  expect(await ui.find({ key: 'folder-copy' })).toBeUndefined()
  await ui.unmount()
})

test('settings saved under the old plugin name (crew@inline) are picked up, and saved under the new one', { options: { ...OPTIONS, relayUrl: '', name: '', key: '' } }, async ($, on) => {
  mock.store(on)
  mock.env(on, { USERPROFILE: 'C:\\Users\\t' })
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('tool.register', async () => ({ value: undefined }) as any)
  on('command.register', async () => ({ value: undefined }) as any)
  on('ui.invalidate', async () => ({ value: undefined }) as any)
  on('session.start', async (_$: unknown, e: any) => e)
  const settings = {
    pluginConfigs: {
      'other@x': { options: { relayUrl: 'http://nope' } },
      'crew@inline': { options: { relayUrl: 'http://10.0.0.9:7777/', name: 'timmy', key: 'k123' } },
    },
  }
  on('fs.read', async (_$: unknown, e: any) =>
    String(e.path).endsWith('\\.claude\\settings.json') ? ({ value: JSON.stringify(settings) } as any) : ({ deny: 'ENOENT' } as any),
  )
  const sets: any[] = []
  on('config.set', async (_$: unknown, e: any) => {
    sets.push(e)
    return { value: e.value } as any
  })
  const calls: { url: string; who: string }[] = []
  on('http.fetch', async (_$: unknown, e: any) => {
    calls.push({ url: e.url, who: e.init?.headers?.['X-Crew-Name'] })
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(POLL) } }
  })
  await $.session.start({ source: 'startup', cwd: 'C:\\Games\\Lava' } as any)
  await settle()
  // connected with the old settings, as the old name
  expect(calls.some(c => c.url.startsWith('http://10.0.0.9:7777/poll') && c.who === 'timmy')).toBe(true)
  expect(sets.map(s => s.key).sort()).toEqual(['crew.key', 'crew.name', 'crew.relayUrl'])
})

test("what crew remembered under the old plugin name (project folders…) is copied once, without overwriting newer values", { options: OPTIONS }, async ($, on) => {
  const kept = new Map<string, unknown>()
  on('store.get', async (_$: unknown, e: any) => ({ value: kept.get(e.key) }) as any)
  on('store.set', async (_$: unknown, e: any) => (kept.set(e.key, e.value), { value: undefined }) as any)
  mock.env(on, { USERPROFILE: 'C:\\Users\\t' })
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('tool.register', async () => ({ value: undefined }) as any)
  on('command.register', async () => ({ value: undefined }) as any)
  on('ui.invalidate', async () => ({ value: undefined }) as any)
  on('session.start', async (_$: unknown, e: any) => e)
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify(POLL) } }))
  const base = OPTIONS.relayUrl.replace(/\/+$/, '')
  kept.set(`cursor:${base}`, 511)
  const old = { [`cursor:${base}`]: 503, [`projectsHome:${base}`]: 'C:\\Crew projects', [`folder:${base}:main`]: 'C:\\Crew projects\\main' }
  let listed = 0
  let fail = true // the first look fails: it must be tried again, not marked done
  on('process.run', async (_$: unknown, e: any) => {
    if (!e.argv.join(' ').includes('crew_inline-*.json')) return { value: { exitCode: 0, stdout: '', stderr: '' } } as any
    listed++
    if (fail) return { value: { exitCode: 1, stdout: '', stderr: 'boom' } } as any
    return { value: { exitCode: 0, stdout: JSON.stringify(old), stderr: '' } } as any
  })
  await $.session.start({ source: 'startup', cwd: 'C:\\Games\\Lava' } as any)
  await settle()
  expect(kept.get(`folder:${base}:main`)).toBeUndefined()
  fail = false
  await $.session.start({ source: 'startup', cwd: 'C:\\Games\\Lava' } as any)
  await settle()
  expect(kept.get(`folder:${base}:main`)).toBe('C:\\Crew projects\\main')
  expect(kept.get(`projectsHome:${base}`)).toBe('C:\\Crew projects')
  expect(kept.get(`cursor:${base}`)).toBe(511) // the newer value stays
  await $.session.start({ source: 'startup', cwd: 'C:\\Games\\Lava' } as any)
  await settle()
  expect(listed).toBe(2) // tried again after the failure, then never again
})

test("a Unity script a teammate's Claude just edited through MCP for Unity is locked by its path in the project", { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('tool.register', async () => ({ value: undefined }) as any)
  on('command.register', async () => ({ value: undefined }) as any)
  on('ui.invalidate', async () => ({ value: undefined }) as any)
  on('session.start', async (_$: unknown, e: any) => e)
  const touched: string[] = []
  const now = Date.now() / 1000
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.url.endsWith('/touch')) {
      touched.push(JSON.parse(e.init.body).path)
      return { value: { status: 200, ok: true, headers: {}, text: '{"ok": true}' } }
    }
    const editing = [{ path: 'Assets/Scripts/Player.cs (Unity)', name: 'bob', at: now - 60 }]
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, editing }) } }
  })
  for (const t of ['script_apply_edits', 'apply_text_edits', 'create_script', 'manage_script'])
    on('tool.call', { tool: `mcp__unityMCP__${t}` }, async () => ({ result: 'ok' }) as any)
  await $.session.start({ source: 'startup', cwd: 'C:\\Games\\Lava' } as any)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const first: any = await $.tool.call({ tool: 'mcp__unityMCP__script_apply_edits', name: 'Player', path: 'Assets/Scripts/', edits: [] } as any)
  expect(first.deny).toContain("bob's Claude edited Assets/Scripts/Player.cs (Unity)")
  const second: any = await $.tool.call({ tool: 'mcp__unityMCP__apply_text_edits', uri: 'mcpforunity://path/Assets/Scripts/Player.cs', edits: [] } as any)
  expect(second.deny).toBeUndefined() // the same script by its other name: the second try goes through
  await $.tool.call({ tool: 'mcp__unityMCP__create_script', path: 'Assets/Scripts/Enemy.cs', contents: '' } as any)
  await $.tool.call({ tool: 'mcp__unityMCP__manage_script', action: 'read', name: 'Enemy', path: 'Assets/Scripts' } as any) // only looking
  await settle()
  expect(touched).toEqual(['Assets/Scripts/Player.cs (Unity)', 'Assets/Scripts/Enemy.cs (Unity)'])
})

test('+ New project in a chat that already has work asks first; a new chat opened for it starts there and leads it', { options: OPTIONS }, async ($, on) => {
  const kept = new Map<string, unknown>([['cursor:http://relay.test:7777', 1], ['membership:http://relay.test:7777', 'joined']])
  on('store.get', async (_$: unknown, e: any) => ({ value: kept.get(e.key) }) as any)
  on('store.set', async (_$: unknown, e: any) => (kept.set(e.key, e.value), { value: undefined }) as any)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('session.turns', async () => ({ value: 4 }) as any) // this chat already has work of its own
  const posts: { url: string; project: string; body: any }[] = []
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.init?.method === 'POST') posts.push({ url: e.url, project: e.init?.headers?.['X-Crew-Project'], body: JSON.parse(e.init.body || '{}') })
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(POLL) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-docs' }) // the Project tab
  await ui.press({ key: 'new-project-open' })
  await ui.input({ key: 'new-project', text: 'Horror' })
  await settle()
  expect(await ui.find({ text: /Start "Horror" in a new chat\?/ } as any)).toBeDefined()
  expect(posts.some(p => p.url.endsWith('/leader'))).toBe(false) // nothing moved yet
  await ui.press({ key: 'move-newchat' })
  await settle()
  expect(await ui.find({ text: /Next: start a new chat/ } as any)).toBeDefined()
  await ui.unmount()
  expect(kept.get('nextChat:http://relay.test:7777')).toMatchObject({ project: 'Horror', lead: true })
})

test('a new chat opened for a new project joins straight in (no "rejoin?"), starts in it and leads it', { options: OPTIONS }, async ($, on) => {
  const kept = new Map<string, unknown>([
    ['membership:http://relay.test:7777', 'joined'], // was in the crew before: a plain new chat would ask first
    ['nextChat:http://relay.test:7777', { project: 'Horror', at: Date.now(), lead: true }],
  ])
  on('store.get', async (_$: unknown, e: any) => ({ value: kept.get(e.key) }) as any)
  on('store.set', async (_$: unknown, e: any) => (kept.set(e.key, e.value), { value: undefined }) as any)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('session.turns', async () => ({ value: 0 }) as any)
  const posts: { url: string; project: string; body: any }[] = []
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.init?.method === 'POST') posts.push({ url: e.url, project: e.init?.headers?.['X-Crew-Project'], body: JSON.parse(e.init.body || '{}') })
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(POLL) } }
  })
  await startSession(on, $)
  await settle()
  expect(posts.some(p => p.url.endsWith('/leader') && p.project === 'Horror' && p.body.name === OPTIONS.name)).toBe(true)
  expect(kept.get('nextChat:http://relay.test:7777')).toBeNull()
})

test('crew_send while the relay is unreachable is queued, and sent by itself once the relay is back', { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  let down = false
  const sent: any[] = []
  on('http.fetch', async (_$: unknown, e: any) => {
    if (down) return { deny: 'ECONNREFUSED: ECONNREFUSED: Unable to connect' } as any
    if (e.url.endsWith('/send')) {
      sent.push(JSON.parse(e.init.body))
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ id: 50, to: 'bob' }) } }
    }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(POLL) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any) // joined and connected
  down = true
  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_send', to: 'bob', kind: 'update', text: 'T5 done' } as any)
  expect(r.result).toContain('queued')
  expect(sent).toHaveLength(0)
  const failedRead: any = await $.tool.call({ tool: 'mcp__crew__crew_read_shared', name: 'plan' } as any)
  expect(failedRead.deny ?? '').not.toContain('crew: crew:') // the engine's "crew:" is said once
  down = false
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any) // a good check-in
  await settle()
  expect(sent).toHaveLength(1)
  expect(sent[0].text).toContain('while the relay was unreachable) T5 done')
  expect(sent[0].to).toBe('bob')
  expect(typeof sent[0].waited).toBe('number') // so the relay knows when it was really written
})

test("an old request that arrives late (after a disconnect) is shown, but not run as new work", { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  const session = mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const submitted: string[] = []
  on('prompt.submit', async (_$: unknown, e: any) => (submitted.push(e.text), e))
  on('turn.complete', async () => ({ text: '' }) as any)
  let polls = 0
  const hourAgo = Date.now() / 1000 - 3600
  on('http.fetch', async () => {
    polls += 1
    const messages = polls === 1 ? [{ id: 9201, from: 'bob', to: 'alice', kind: 'request', text: 'Build T7 and T8', at: hourAgo }] : []
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, messages, cursor: 9201 }) } }
  })
  await $.turn.complete({ reason: 'answer', text: 'done' } as any) // idle
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  expect(submitted.join(' ')).not.toContain('Build T7 and T8') // not re-run
  const shown = JSON.stringify(session.appended().map(r => r.message.content))
  expect(shown).toContain('Build T7 and T8')
  expect(shown).toContain('An old request')
})

// 1.24.1: a heads-up written hours earlier, sent from the writer's outbox once the relay was back, started a turn as new work
const OUTBOX_VARIANTS: [string, (at: number) => Record<string, number>][] = [
  ['the relay says when it was written', at => ({ written: at - 7200 })],
  ['an older sender only says so in its text', () => ({})],
]
for (const [label, extra] of OUTBOX_VARIANTS) {
  test(`a request that waited on the sender's side is shown, but not run as new work (${label})`, { options: OPTIONS }, async ($, on) => {
    mock.store(on, { 'cursor:http://relay.test:7777': 1 })
    const session = mock.session(on)
    on('ui.status', async () => ({ value: undefined }))
    on('ui.toast', async () => ({ value: undefined }))
    const submitted: string[] = []
    on('prompt.submit', async (_$: unknown, e: any) => (submitted.push(e.text), e))
    on('turn.complete', async () => ({ text: '' }) as any)
    let polls = 0
    const now = Date.now() / 1000
    const when = new Date((now - 7200) * 1000).toISOString().slice(11, 23)
    on('http.fetch', async () => {
      polls += 1
      const messages =
        polls === 1
          ? [{ id: 9211, from: 'bob', to: 'alice', kind: 'request', project: 'main', at: now, ...extra(now),
               text: `(written ${when} UTC, while the relay was unreachable) Redo the lobby` }]
          : []
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, messages, cursor: 9211 }) } }
    })
    await $.turn.complete({ reason: 'answer', text: 'done' } as any) // idle
    await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
    await settle()
    expect(submitted.join(' ')).not.toContain('Redo the lobby') // not run
    const shown = JSON.stringify(session.appended().map(r => r.message.content))
    expect(shown).toContain('Redo the lobby')
    expect(shown).toContain("couldn't reach the relay when they sent it")
  })
}

test('a request from another project is shown here, but never started by itself, even for the leader', { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  const session = mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const submitted: string[] = []
  on('prompt.submit', async (_$: unknown, e: any) => (submitted.push(e.text), e))
  on('turn.complete', async () => ({ text: '' }) as any)
  let polls = 0
  const now = Date.now() / 1000
  on('http.fetch', async () => {
    polls += 1
    const messages =
      polls === 1
        ? [
            { id: 9221, from: 'bob', to: 'alice', kind: 'request', text: 'Polish the boat panel', project: 'Tweener', at: now },
            { id: 9222, from: 'bob', to: 'alice', kind: 'request', text: 'Review the plan', project: 'main', at: now },
          ]
        : []
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, messages, cursor: 9222 }) } } // alice leads main
  })
  await $.turn.complete({ reason: 'answer', text: 'done' } as any) // idle
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  expect(submitted.join(' ')).not.toContain('Polish the boat panel')
  expect(submitted.join(' ')).toContain('Review the plan') // this chat's own project still starts it
  const shown = JSON.stringify(session.appended().map(r => r.message.content))
  expect(shown).toContain('Polish the boat panel')
  expect(shown).toContain("wasn't started here by itself")
})

test('crew_status is short by default: open tasks in full, done ones counted; all and id show more', { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  on('ui.status', async () => ({ value: undefined }))
  const done = Array.from({ length: 30 }, (_, i) => ({ id: 100 + i, title: `Old job ${i}`, note: 'x'.repeat(400), status: 'done', owner: 'bob', at: 0 }))
  const long = { id: 9301, from: 'bob', to: 'all', kind: 'chat', text: `start ${'y'.repeat(900)} end`, at: 0 }
  on('http.fetch', async () => ({
    value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, tasks: [...POLL.tasks, ...done], messages: [long], cursor: 9301 }) },
  }))
  const short: any = await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  expect(short.result).toContain('T3 [open')
  expect(short.result).toContain('Done: 30')
  expect(short.result).not.toContain('x'.repeat(400)) // no done notes
  expect(short.result).toContain('crew_status id 9301 has the rest')
  expect(short.result.length).toBeLessThan(3000)
  const all: any = await $.tool.call({ tool: 'mcp__crew__crew_status', all: true } as any)
  expect(all.result).toContain('x'.repeat(400))
  const one: any = await $.tool.call({ tool: 'mcp__crew__crew_status', id: 9301 } as any)
  expect(one.result).toContain(' end')
})

test('past 100% with extra usage you are not "out": crew shows extra usage instead', { options: OPTIONS }, async ($, on) => {
  const seen = fakeRelay(on)
  on('session.measure', async (_$: unknown, e: any) => ({ changed: e.changed }) as any)
  await $.session.measure({ context: {}, rateLimits: [{ kind: 'five_hour', percentUsed: 100 }], changed: ['rateLimits'] } as any)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  const sends = seen.filter(s => s.url.endsWith('/send')).map(s => JSON.parse(s.init.body))
  expect(sends.some(b => b.kind === 'out')).toBe(false)
  const last = seen[seen.length - 1].init.headers
  expect(last['X-Crew-Usage-Detail']).toBe('100% session · extra usage')
  expect(last['X-Crew-Activity']).not.toBe('out')
})

test("a catch-up only has this chat's project: a message from another project waits for that project's chat", { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  const session = mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const messages = [
    { id: 9401, from: 'bob', to: 'all', kind: 'chat', text: 'main news', at: 0 },
    { id: 9402, from: 'pluh', to: 'alice', kind: 'request', text: 'timeline T40', project: 'Tweener', at: 0 },
  ]
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, messages, cursor: 9402 }) } }))
  await startSession(on, $)
  await settle()
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'leave' })
  await ui.press({ key: 'leave-yes' })
  await settle()
  await ui.press({ key: 'join' })
  await settle()
  await ui.unmount()
  const text = JSON.stringify(session.appended().map(r => r.message.content))
  expect(text).toContain('(1 older message not shown') // main's news only: Tweener's request isn't counted
  expect(text).not.toContain('timeline T40')
})

// -- 1.17: which chat is where (C1, C3), invites easier to find (C2)

function keptStore(on: any, entries: [string, unknown][] = []) {
  const kept = new Map<string, unknown>(entries)
  on('store.get', async (_$: unknown, e: any) => ({ value: kept.get(e.key) }) as any)
  on('store.set', async (_$: unknown, e: any) => (kept.set(e.key, e.value), { value: undefined }) as any)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  return kept
}

test('a chat that is used remembers it is in its project', { options: OPTIONS }, async ($, on) => {
  const kept = keptStore(on)
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify(POLL) } }))
  on('turn.start', async (_$: unknown, e: any) => ({ turnId: e.turnId ?? 't1' }) as any)
  await startSession(on, $) // this chat's folder is /tmp
  await $.turn.start({ turnId: 't1' } as any)
  await settle()
  const list = kept.get('chatsFor:http://relay.test:7777:main') as { cwd: string; at: number }[]
  expect(list?.[0]?.cwd).toBe('/tmp')
  expect(Date.now() - (list?.[0]?.at ?? 0)).toBeLessThan(60000)
})

test('the move question says "Use this chat", and warns when this PC already has a chat in that project', { options: OPTIONS }, async ($, on) => {
  const other = 'C:\\Games\\HorrorChat'
  const kept = keptStore(on, [
    ['chatsFor:http://relay.test:7777:Horror', [{ cwd: other, at: Date.UTC(2026, 9, 20, 12, 0) }]],
    [`project:http://relay.test:7777:${other}`, 'Horror'],
  ])
  on('session.turns', async () => ({ value: 3 }) as any) // this chat already has work
  const projects = [
    { name: 'main', leader: 'alice', openTasks: 0, docs: 0, here: ['alice'] },
    { name: 'Horror', leader: 'alice', openTasks: 0, docs: 0, here: [] },
  ]
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, projects }) } }))
  await startSession(on, $)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-docs' })
  await ui.press({ key: 'project-switch' })
  await ui.press({ key: 'proj-open-Horror' })
  await settle()
  expect(await ui.find({ text: /Wait!! You already have a chat for Horror \(last used Oct 20, \d\d:\d\d\)/ } as any)).toBeDefined()
  expect((await ui.find({ key: 'move-here' }))?.text).toContain('Use this chat')
  await ui.press({ key: 'move-cancel' })
  // that chat has moved on to another project since: no warning
  kept.set(`project:http://relay.test:7777:${other}`, 'main')
  await ui.press({ key: 'proj-open-Horror' })
  await settle()
  expect(await ui.find({ text: /Open "Horror" in a new chat\?/ } as any)).toBeDefined()
  expect(await ui.find({ text: /Wait!!/ } as any)).toBeUndefined()
  await ui.press({ key: 'move-cancel' })
  await ui.unmount()
})

test('the project list names who is where, with you as "this chat" or "another chat", and ↻ re-reads it', { options: OPTIONS }, async ($, on) => {
  keptStore(on)
  let reads = 0
  const projects = [
    { name: 'main', leader: 'alice', openTasks: 1, docs: 0, here: ['alice', 'bob'] },
    { name: 'lava', leader: 'alice', openTasks: 0, docs: 0, here: ['alice'] },
  ]
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.url.includes('/poll')) reads += 1
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, projects }) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-docs' })
  expect(await ui.find({ text: /here: you \(this chat\), bob/ } as any)).toBeDefined()
  await ui.press({ key: 'section-projects' })
  expect(await ui.find({ text: /lava.*here: you \(another chat\)/ } as any)).toBeDefined()
  expect(await ui.find({ text: /Some projects are members-only: ask a member to add you\./ } as any)).toBeDefined()
  const before = reads
  await ui.press({ key: 'projects-refresh' })
  await settle()
  expect(reads).toBeGreaterThan(before)
  await ui.unmount()
  const listed: any = await $.tool.call({ tool: 'mcp__crew__crew_project' } as any)
  expect(String(listed.result)).toContain('Some projects are members-only: ask a member to add you.')
})

test('switching projects is a list in the pane, not a dropdown that scrolls back to the top on every check-in', { options: OPTIONS }, async ($, on) => {
  keptStore(on)
  const projects = [
    { name: 'main', leader: 'alice', openTasks: 1, docs: 0, here: ['alice', 'bob'] },
    { name: 'lava', leader: 'alice', openTasks: 2, docs: 0, here: ['bob'], unread: 3 },
  ]
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, projects }) } }))
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-docs' })
  expect(await ui.find({ text: /Working on main/ } as any)).toBeDefined()
  expect(await ui.find({ key: 'project' })).toBeUndefined() // no dropdown: the desktop app scrolls an open one back on each redraw
  expect((await ui.find({ key: 'project-switch' }))?.props.label).toBe('Switch ▾')
  await ui.press({ key: 'project-switch' })
  expect(await ui.find({ text: /lava.*3 new/ } as any)).toBeDefined() // right below: every project, with its news
  expect(await ui.find({ key: 'proj-open-lava' })).toBeDefined()
  expect((await ui.find({ key: 'project-switch' }))?.props.label).toBe('Switch ▴')
  await ui.press({ key: 'project-switch' })
  expect(await ui.find({ key: 'proj-open-lava' })).toBeUndefined() // folded away again
  await ui.unmount()
})

test('a members-only project has "+ Add someone" right in its summary', { options: OPTIONS }, async ($, on) => {
  keptStore(on)
  const posts: { url: string; body: any }[] = []
  const projects = [
    { name: 'main', leader: 'alice', openTasks: 0, docs: 0, here: [] },
    { name: 'secret', leader: 'alice', openTasks: 0, docs: 0, here: ['alice'], private: true, members: ['alice'] },
  ]
  const peers = [
    { name: 'alice', online: true, lastSeen: 0, activity: 'idle', leader: true },
    { name: 'bob', online: true, lastSeen: 0, activity: 'idle', leader: false },
  ]
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.init?.method === 'POST') {
      posts.push({ url: e.url, body: JSON.parse(e.init.body) })
      return { value: { status: 200, ok: true, headers: {}, text: '{"members": ["alice", "bob"]}' } }
    }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, peers, projects, project: 'secret' }) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_project', name: 'secret' } as any)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-docs' })
  await settle()
  expect(await ui.find({ text: /🔒 Members only: alice/ } as any)).toBeDefined()
  expect(await ui.find({ key: 'member-add-bob' })).toBeUndefined() // folded until asked
  await ui.press({ key: 'member-add-open' })
  await ui.press({ key: 'member-add-bob' })
  await settle()
  await ui.unmount()
  expect(posts.find(p => p.url.endsWith('/project/members'))?.body).toEqual({ add: ['bob'] })
  await $.tool.call({ tool: 'mcp__crew__crew_project', name: 'main' } as any)
})

test('with the relay unreachable, crew_status and crew_read_shared answer from the last saved copy', { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  let down = false
  on('http.fetch', async (_$: unknown, e: any) => {
    if (down) return { deny: 'ECONNREFUSED: Unable to connect' } as any
    const body = e.url.includes('/shared?name=') ? { name: 'plan', by: 'bob', content: 'Goal: a tower defense game' } : POLL
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await $.tool.call({ tool: 'mcp__crew__crew_read_shared', name: 'plan' } as any)
  down = true
  const status: any = await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  expect(status.result).toContain("the relay can't be reached right now")
  expect(status.result).toContain('T3 [open') // the board as last seen
  const doc: any = await $.tool.call({ tool: 'mcp__crew__crew_read_shared', name: 'plan' } as any)
  expect(doc.result).toContain('Saved copy')
  expect(doc.result).toContain('Goal: a tower defense game')
})

test('at 90% of a limit while holding tasks, this Claude is asked once to hand them over', { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  const session = mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  const held = { ...POLL, leader: 'bob', tasks: [{ id: 5, title: 'Waves', note: '', status: 'claimed', owner: 'alice', assignee: 'alice', by: 'bob', at: 0 }] }
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify(held) } }))
  on('session.measure', async (_$: unknown, e: any) => ({ changed: e.changed }) as any)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const measure = (pct: number) =>
    $.session.measure({ context: {}, rateLimits: [{ kind: 'five_hour', percentUsed: pct, resetsAt: '2026-10-26T00:00:00Z' }], changed: ['rateLimits'] } as any)
  await measure(80)
  await settle()
  expect(JSON.stringify(session.appended())).not.toContain('handover note')
  await measure(92)
  await measure(95)
  await settle()
  const notes = session.appended().filter(r => JSON.stringify(r.message.content).includes('handover note'))
  expect(notes).toHaveLength(1)
  expect(JSON.stringify(notes[0].message.content)).toContain('T5')
  expect(JSON.stringify(notes[0].message.content)).toContain('tell bob')
})

test("crew_status shows a task's order, what it's blocked on and who checked it", { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  on('ui.status', async () => ({ value: undefined }))
  const tasks = [
    { id: 3, title: 'Skeleton', note: '', status: 'done', owner: 'alice', assignee: null, by: 'alice', at: 0, checkedBy: 'alice' },
    { id: 4, title: 'Enemies', note: '', status: 'open', owner: null, assignee: 'bob', by: 'alice', at: 0, after: [3, 6], waiting: [6], blocked: 'needs the art' },
  ]
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, tasks }) } }))
  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_status', all: true } as any)
  expect(r.result).toContain('T4 [open · for bob · waits for T6 · blocked: needs the art] Enemies')
  expect(r.result).toContain('T3 [done · alice · checked by alice] Skeleton')
})

// -- 1.18: the Tasks tab shows order and review (the relay's after / blocked / checkedBy, mocked here)

function orderedRelay(on: any, leader: string, relayVersion = '1.18.0', acting: string | null = null) {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const tasks = [
    { id: 3, title: 'Skeleton', note: '', status: 'done', owner: 'alice', assignee: null, by: 'alice', at: 0 },
    { id: 4, title: 'Enemy AI', note: '', status: 'done', owner: 'bob', assignee: 'bob', by: 'alice', at: 0, checkedBy: 'alice', checkedAt: 100 },
    { id: 5, title: 'Boss fight', note: '', status: 'open', owner: null, assignee: 'bob', by: 'alice', at: 0, after: [3, 6], waiting: [6] }, // T3 is done: the relay only lists T6 as still waiting
    { id: 6, title: 'Lava pits', note: '', status: 'claimed', owner: 'bob', assignee: 'bob', by: 'alice', at: 0, blocked: 'needs the map from T3' },
  ]
  const posts: any[] = []
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.init?.method === 'POST') {
      posts.push(JSON.parse(e.init.body))
      return { value: { status: 200, ok: true, headers: {}, text: '{"id": 3}' } }
    }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, leader, acting, tasks, version: relayVersion }) } }
  })
  return posts
}

test('the Tasks tab shows what a task waits for, why it is blocked, and who checked the done ones', { options: OPTIONS }, async ($, on) => {
  const posts = orderedRelay(on, 'alice') // alice (us) leads
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-tasks' })
  expect(await ui.find({ text: /waits for T6/ } as any)).toBeDefined()
  expect(await ui.find({ text: /waits for T3/ } as any)).toBeUndefined()
  expect(await ui.find({ text: /🚧 blocked: needs the map from T3/ } as any)).toBeDefined()
  expect(await ui.find({ text: /✓ T4 Enemy AI · checked by alice/ } as any)).toBeDefined()
  expect(await ui.find({ key: 'task-check-4' })).toBeUndefined() // already checked
  await ui.press({ key: 'task-check-3' })
  await settle()
  await ui.unmount()
  expect(posts).toContainEqual({ action: 'check', id: 3 })
})

test('only the leader gets Check; everyone else sees the task waiting for the check', { options: OPTIONS }, async ($, on) => {
  orderedRelay(on, 'bob') // bob leads, not us
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-tasks' })
  expect(await ui.find({ key: 'task-check-3' })).toBeUndefined()
  expect(await ui.find({ text: /T3 Skeleton.*waiting for bob's check/ } as any)).toBeDefined()
  await ui.unmount()
})

test('an older relay (no reviews yet) never lists old done tasks as waiting for a check', { options: OPTIONS }, async ($, on) => {
  orderedRelay(on, 'alice', '1.17.1')
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-tasks' })
  expect(await ui.find({ key: 'task-check-3' })).toBeUndefined()
  expect(await ui.find({ text: /waits for T6/ } as any)).toBeDefined() // the order still shows when the relay sends it
  await ui.unmount()
})

test('the acting leader gets Check too while the leader is away', { options: OPTIONS }, async ($, on) => {
  const posts = orderedRelay(on, 'bob', '1.18.0', 'alice') // bob leads, alice (us) stands in
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-tasks' })
  await ui.press({ key: 'task-check-3' })
  await settle()
  await ui.unmount()
  expect(posts).toContainEqual({ action: 'check', id: 3 })
})

test('a host on the old port 7777 moves to 7787, and what crew remembered comes along', { options: { ...OPTIONS, relayUrl: 'http://127.0.0.1:7777' } }, async ($, on) => {
  const kept = new Map<string, unknown>([['folder:http://127.0.0.1:7777:main', 'C:\\Games\\Lava'], ['cursor:http://127.0.0.1:7777', 5]])
  on('store.get', async (_$: unknown, e: any) => ({ value: kept.get(e.key) }) as any)
  on('store.set', async (_$: unknown, e: any) => (kept.set(e.key, e.value), { value: undefined }) as any)
  on('store.keys', async () => ({ value: [...kept.keys()] }) as any)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const sets: any[] = []
  on('config.set', async (_$: unknown, e: any) => (sets.push(e), { value: e.value }) as any)
  const urls: string[] = []
  on('http.fetch', async (_$: unknown, e: any) => (urls.push(e.url), { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(POLL) } }))
  await startSession(on, $)
  await settle()
  expect(sets.find(s => s.key === 'crew.relayUrl')?.value).toBe('http://127.0.0.1:7787')
  expect(kept.get('folder:http://127.0.0.1:7787:main')).toBe('C:\\Games\\Lava')
  expect(kept.get('cursor:http://127.0.0.1:7787')).toBeGreaterThanOrEqual(5)
  expect((kept.get('relayNow') as any)?.relayUrl).toBe('http://127.0.0.1:7787') // the Clawds window and crew log follow
  expect(urls.some(u => u.startsWith('http://127.0.0.1:7787/poll'))).toBe(true)
  expect(urls.some(u => u.startsWith('http://127.0.0.1:7777/'))).toBe(false)
})

test('a teammate whose relay moved to 7787 follows it there by itself (a game server answers on 7777)', { options: { ...OPTIONS, relayUrl: 'http://10.0.0.9:7777' } }, async ($, on) => {
  mock.store(on, { 'cursor:http://10.0.0.9:7777': 1 })
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const sets: any[] = []
  on('config.set', async (_$: unknown, e: any) => (sets.push(e), { value: e.value }) as any)
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.url.startsWith('http://10.0.0.9:7777')) return { deny: 'Parse Error: Expected HTTP/' } as any // Terraria's server
    if (e.url === 'http://10.0.0.9:7787/health') return { value: { status: 200, ok: true, headers: {}, text: '{"ok": true, "version": "1.18.4"}' } }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(POLL) } }
  })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any) // fails on 7777, finds the relay on 7787
  await settle()
  expect(sets.find(s => s.key === 'crew.relayUrl')?.value).toBe('http://10.0.0.9:7787')
  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  expect(r.result).toContain('T3 [open')
  expect(r.result).not.toContain("can't be reached")
})

test('a setting saves under the name this Claude Code gives it (crew@claude-crew.name, not crew.name)', { options: OPTIONS }, async ($, on) => {
  fakeRelay(on)
  on('ui.toast', async () => ({ value: undefined }))
  on('config.list', async () => ({ value: [{ key: 'crew@claude-crew.name', label: 'Your name', kind: 'text', value: 'alice' }] }) as any)
  const sets: any[] = []
  on('config.set', async (_$: unknown, e: any) => (sets.push(e), { value: e.value }) as any)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'settings' })
  await ui.input({ key: 'opt-name', text: 'alicia' })
  await settle()
  await ui.unmount()
  expect(sets.map(s => s.key)).toEqual(['crew@claude-crew.name'])
})

test("with no settings row for crew, crew keeps its own copy and uses a new key at once", { options: OPTIONS }, async ($, on) => {
  const kept = new Map<string, unknown>()
  on('store.get', async (_$: unknown, e: any) => ({ value: kept.get(e.key) }) as any)
  on('store.set', async (_$: unknown, e: any) => (kept.set(e.key, e.value), { value: undefined }) as any)
  on('ui.status', async () => ({ value: undefined }))
  const toasts: string[] = []
  on('ui.toast', async (_$: unknown, e: any) => (toasts.push(e.text), { value: undefined }))
  on('config.list', async () => ({ value: [] }) as any) // this install lists no rows for crew
  const keys: string[] = []
  on('http.fetch', async (_$: unknown, e: any) => (keys.push(e.init?.headers?.['X-Crew-Key']), { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(POLL) } }))
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'settings' })
  await ui.input({ key: 'opt-key', text: 'personal-123' })
  await settle()
  await ui.unmount()
  expect(kept.get('opt:key')).toBe('personal-123')
  expect(kept.get('keyFor:http://relay.test:7777')).toBe('personal-123')
  expect(toasts.join(' ')).toContain('kept key')
  expect(toasts.join(' ')).not.toContain('crew: crew:')
  keys.length = 0
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  expect(keys.every(k => k === 'personal-123')).toBe(true)
})

test("a friend moved from the old port keeps their personal key (the relay turned the shared one away)", { options: { ...OPTIONS, relayUrl: 'http://10.0.0.9:7777', name: 'cori', key: 'shared-key' } }, async ($, on) => {
  const kept = new Map<string, unknown>([['keyFor:http://10.0.0.9:7777', 'cori-personal']])
  on('store.get', async (_$: unknown, e: any) => ({ value: kept.get(e.key) }) as any)
  on('store.set', async (_$: unknown, e: any) => (kept.set(e.key, e.value), { value: undefined }) as any)
  on('store.keys', async () => ({ value: [...kept.keys()] }) as any)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  on('config.list', async () => ({ value: [] }) as any) // and this Claude Code takes no plugin settings
  const refused: string[] = []
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.url.startsWith('http://10.0.0.9:7777')) return { deny: 'Parse Error: Expected HTTP/' } as any // a game server
    if (e.url === 'http://10.0.0.9:7787/health') return { value: { status: 200, ok: true, headers: {}, text: '{"ok": true, "version": "1.18.6"}' } }
    if (e.url.startsWith('http://10.0.0.9:7787') && e.init?.headers?.['X-Crew-Key'] !== 'cori-personal') {
      refused.push(e.url)
      return { value: { status: 401, ok: false, headers: {}, text: '{"error": "cori has a personal key: use the invite the host sent you"}' } }
    }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(POLL) } }
  })
  await startSession(on, $)
  await settle()
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any) // 7777 fails, the relay is found on 7787
  await settle()
  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  expect(r.result).toContain('T3 [open')
  expect(refused).toEqual([]) // never sent the shared key to the new address
  expect(kept.get('opt:relayUrl')).toBe('http://10.0.0.9:7787') // next start goes straight there
})

test("the project's Claudes talking to each other show in /crew and crew_status, but never reach this Claude by themselves", { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  const session = mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  const toasts: string[] = []
  on('ui.toast', async (_$: unknown, e: any) => (toasts.push(e.text), { value: undefined }))
  const submitted: string[] = []
  on('prompt.submit', async (_$: unknown, e: any) => (submitted.push(e.text), e))
  const team = [{ id: 9501, from: 'bob', to: 'carol', kind: 'request', text: 'does the gate use Config?', project: 'main', team: true, at: 0 }]
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, team, cursor: 9501 }) } }))
  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  expect(r.result).toContain('bob -> carol [request]: does the gate use Config?')
  expect(JSON.stringify(session.appended())).not.toContain('does the gate') // no tokens unless it asks
  expect(submitted).toEqual([])
  expect(toasts.join(' ')).not.toContain('does the gate')
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-chat' })
  expect(await ui.find({ text: /does the gate use Config\?/ } as any)).toBeDefined()
  expect(await ui.find({ text: /bob's Claude · → carol/ } as any)).toBeDefined()
  await ui.unmount()
})

for (const [autoRun, wakes] of [['project', true], ['leader', false], ['off', false]] as const) {
  test(`Auto-run "${autoRun}": a project member's request ${wakes ? 'starts' : "doesn't start"} an idle Claude`, { options: { ...OPTIONS, autoRun } }, async ($, on) => {
    mock.store(on, { 'cursor:http://relay.test:7777': 1 })
    mock.session(on)
    on('ui.status', async () => ({ value: undefined }))
    on('ui.toast', async () => ({ value: undefined }))
    const submitted: string[] = []
    on('prompt.submit', async (_$: unknown, e: any) => (submitted.push(e.text), e))
    on('turn.complete', async () => ({ text: '' }) as any)
    let polls = 0
    on('http.fetch', async () => {
      polls += 1
      const messages =
        polls === 1
          ? [
              { id: 9601, from: 'carol', to: 'alice', kind: 'request', text: 'gate question', project: 'main', at: 0 },
              { id: 9602, from: 'carol', to: 'alice', kind: 'request', text: 'other project', project: 'Tweener', at: 0 },
            ]
          : []
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, leader: 'bob', messages, cursor: 9602 }) } }
    })
    await $.turn.complete({ reason: 'answer', text: 'done' } as any) // idle
    await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
    await settle()
    expect(submitted.some(s => s.includes('gate question'))).toBe(wakes)
    expect(submitted.some(s => s.includes('other project'))).toBe(false) // a request from another project never does
  })
}

for (const [kept, wakes] of [['leader', false], ['', true]] as const) {
  test(`an Auto-run choice Claude Code wouldn't save still counts after a restart (${kept || 'none kept'})`, { options: OPTIONS }, async ($, on) => {
    mock.store(on, { 'cursor:http://relay.test:7777': 1, ...(kept ? { 'opt:autoRun': kept } : {}) })
    mock.session(on)
    on('ui.status', async () => ({ value: undefined }))
    on('ui.toast', async () => ({ value: undefined }))
    const submitted: string[] = []
    on('prompt.submit', async (_$: unknown, e: any) => (submitted.push(e.text), e))
    let polls = 0
    on('http.fetch', async (_$: unknown, e: any) => {
      if (!e.url.includes('/poll')) return { value: { status: 200, ok: true, headers: {}, text: '{}' } }
      polls += 1
      const messages = polls === 1 ? [{ id: 9701, from: 'carol', to: 'alice', kind: 'request', text: 'gate question', project: 'main', at: 0 }] : []
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, leader: 'bob', messages, cursor: 9701 }) } }
    })
    await startSession(on, $)
    await settle()
    expect(submitted.some(s => s.includes('gate question'))).toBe(wakes)
  })
}

// -- 1.26: the 🌙 mark (the leader or the host says an AI teammate may do a task unattended) and an AI's claim that
// runs out (the relay's unattended / leaseUntil, mocked here)

test('crew_task passes the 🌙 mark to the relay, and says so when an older relay leaves it out', { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  const posts: any[] = []
  let knowsMark = true
  on('http.fetch', async (_$: unknown, e: any) => {
    if (e.init?.method === 'POST' && e.url.endsWith('/tasks')) {
      const body = JSON.parse(e.init.body)
      posts.push(body)
      const t = { ...POLL.tasks[0], ...(knowsMark && body.unattended ? { unattended: true } : {}) }
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(t) } }
    }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(POLL) } }
  })
  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_task', action: 'edit', id: '3', unattended: true } as any)
  expect(posts[0]).toEqual({ action: 'edit', id: '3', unattended: true })
  expect(r.result).toBe('T3 [open · for bob · 🌙 OK unattended] Write login tests')
  await $.tool.call({ tool: 'mcp__crew__crew_task', action: 'claim', id: '3' } as any)
  expect('unattended' in posts[1]).toBe(false) // only sent when it's given
  knowsMark = false // a relay from before the mark
  const old: any = await $.tool.call({ tool: 'mcp__crew__crew_task', action: 'edit', id: '3', unattended: true } as any)
  expect(old.result).toContain("The 🌙 mark didn't change")
})

test("crew_status shows a task marked 🌙 OK unattended, and when an AI teammate's claim on one runs out", { options: OPTIONS }, async ($, on) => {
  mock.store(on, { 'cursor:http://relay.test:7777': 1 })
  on('ui.status', async () => ({ value: undefined }))
  const until = Date.UTC(2026, 10, 24, 14, 5) / 1000
  const tasks = [
    { id: 4, title: 'Polish the lobby', note: '', status: 'open', owner: null, assignee: null, by: 'alice', at: 0, unattended: true },
    { id: 5, title: 'Lava pits', note: '', status: 'claimed', owner: 'GPT', assignee: null, by: 'alice', at: 0, unattended: true, leaseUntil: until },
  ]
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, tasks }) } }))
  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  expect(r.result).toContain('T4 [open · 🌙 OK unattended] Polish the lobby')
  expect(r.result).toContain('T5 [claimed · GPT · 🌙 OK unattended · claim runs out 14:05 UTC unless they keep working] Lava pits')
})

function moonRelay(on: any, relay: { leader: string; acting?: string; version?: string; refuse?: boolean }) {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  on('process.run', async () => ({ value: { exitCode: 0, stdout: '', stderr: '' } }))
  const toasts: string[] = []
  on('ui.toast', async (_$: unknown, e: any) => (toasts.push(e.text), { value: undefined }))
  const tasks = [
    { id: 3, title: 'Polish the lobby', note: '', status: 'open', owner: null, assignee: null, by: 'alice', at: 0 },
    { id: 4, title: 'Lava pits', note: '', status: 'open', owner: null, assignee: null, by: 'alice', at: 0, unattended: true },
  ]
  const posts: any[] = []
  on('http.fetch', async (_$: unknown, e: any) => {
    const version = relay.version ?? '1.26.0' // a relay that knows the mark
    if (e.init?.method === 'POST' && e.url.endsWith('/tasks')) {
      posts.push(JSON.parse(e.init.body))
      return relay.refuse
        ? { value: { status: 403, ok: false, headers: {}, text: '{"error": "only the leader or the host marks a task 🌙 OK to do unattended"}' } }
        : { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(tasks[0]) } }
    }
    const body = e.url.endsWith('/health') ? { ok: true, version } : { ...POLL, leader: relay.leader, acting: relay.acting ?? null, tasks, version }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  return { posts, toasts }
}

test('the leader marks a task 🌙 OK unattended in the Tasks tab, takes the mark off, and hears why the relay said no', { options: OPTIONS }, async ($, on) => {
  const relay = { leader: 'alice', refuse: false } // alice (us) leads
  const { posts, toasts } = moonRelay(on, relay)
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-tasks' })
  expect(await ui.find({ text: /T4 \[open · 🌙\] Lava pits/ } as any)).toBeDefined()
  expect(((await ui.find({ key: 'task-unattended-3' })) as any).props.label).toBe('🌙 OK unattended')
  expect(((await ui.find({ key: 'task-unattended-4' })) as any).props.label).toBe('🌙 unmark')
  await ui.press({ key: 'task-unattended-3' })
  await ui.press({ key: 'task-unattended-4' })
  await settle()
  expect(posts).toContainEqual({ action: 'edit', id: '3', unattended: true })
  expect(posts).toContainEqual({ action: 'edit', id: '4', unattended: false })
  relay.refuse = true // the relay knows better who may
  await ui.press({ key: 'task-unattended-3' })
  await settle()
  await ui.unmount()
  expect(toasts.some(t => t.includes('only the leader or the host marks a task 🌙 OK to do unattended'))).toBe(true)
})

test('everyone sees the 🌙 mark, but only the leader or acting leader gets its button, and only on a relay that knows it', { options: OPTIONS }, async ($, on) => {
  const relay: { leader: string; acting?: string; version?: string } = { leader: 'bob' } // bob leads, and this PC doesn't host
  moonRelay(on, relay)
  const tasksTab = async () => {
    await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
    const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
    await ui.press({ key: 'tab-tasks' })
    return ui
  }
  let ui = await tasksTab()
  expect(await ui.find({ text: /T4 \[open · 🌙\] Lava pits/ } as any)).toBeDefined()
  expect(await ui.find({ key: 'task-unattended-3' })).toBeUndefined()
  expect(await ui.find({ key: 'task-unattended-4' })).toBeUndefined()
  await ui.unmount()
  relay.acting = 'alice' // standing in for bob while he's away
  ui = await tasksTab()
  expect(await ui.find({ key: 'task-unattended-3' })).toBeDefined()
  await ui.unmount()
  Object.assign(relay, { leader: 'alice', acting: undefined, version: '1.25.1' }) // leads, on a relay from before the mark
  ui = await tasksTab()
  expect(await ui.find({ key: 'task-done-3' })).toBeDefined()
  expect(await ui.find({ key: 'task-unattended-3' })).toBeUndefined()
  await ui.unmount()
})

test('the host gets the 🌙 button too, without leading', { options: { ...OPTIONS, relayUrl: 'http://127.0.0.1:7787' } }, async ($, on) => {
  const { posts } = moonRelay(on, { leader: 'bob' })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  await settle()
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-tasks' })
  await ui.press({ key: 'task-unattended-4' })
  await settle()
  await ui.unmount()
  expect(posts).toContainEqual({ action: 'edit', id: '4', unattended: false })
})

// -- teammates elsewhere: who's in another project when work goes their way, and who has Roblox Studio in Play mode
// (the relay's X-Crew-Play / peers' playing, mocked here)

test("Roblox Studio's Play mode is told to the crew (X-Crew-Play) once it started, and Stop clears it", { options: OPTIONS }, async ($, on) => {
  const seen = fakeRelay(on)
  const PLAY = 'mcp__Roblox_Studio__start_stop_play'
  let refuse = false
  on('tool.call', { tool: PLAY }, async () => {
    await settle(80) // Studio takes a moment: the check-in from before the call is done by then
    return (refuse ? { deny: 'Studio is not open' } : { result: 'ok' }) as any
  })
  const play = async (is_start: boolean, extra = {}) => {
    const from = seen.length
    await $.tool.call({ tool: PLAY, is_start, studio_id: 'x', ...extra } as any)
    await settle()
    const atOnce = seen.slice(from).map(s => s.init.headers['X-Crew-Play'])
    await $.tool.call({ tool: 'mcp__crew__crew_status' } as any) // the next check-in
    return { atOnce, next: seen[seen.length - 1].init.headers['X-Crew-Play'] }
  }
  const started = await play(true)
  expect(started.atOnce).toContain('Roblox Studio') // checked in right away, not on the next round
  expect(started.next).toBe('Roblox Studio')
  expect((await play(false)).next).toBe('')
  refuse = true
  expect((await play(true)).next).toBe('') // refused: Studio never started
  refuse = false
  expect((await play(true, { agentId: 'a1' })).next).toBe('Roblox Studio') // a subagent's Play counts too
  expect((await play(false, { agentId: 'a1' })).next).toBe('')
  await settle()
})

test("crew_status and the Crew tab say who's in another project, and who has Roblox Studio in Play mode", { options: OPTIONS }, async ($, on) => {
  mock.store(on)
  on('ui.status', async () => ({ value: undefined }))
  const peers = [
    { name: 'alice', online: true, lastSeen: 0, activity: 'idle', leader: true, project: 'main' },
    { name: 'bob', online: true, lastSeen: 0, activity: 'working', leader: false, project: 'Tweener', playing: 'Roblox Studio' },
    { name: 'carol', online: true, lastSeen: 0, activity: 'idle', leader: false, project: '(private)' },
    { name: 'dave', online: false, lastSeen: 0, activity: 'idle', leader: false, project: 'Tweener', playing: 'Roblox Studio' },
  ]
  on('http.fetch', async () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ ...POLL, peers }) } }))
  const r: any = await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  expect(r.result).toContain(
    'Crew: alice (leader): idle, bob: working · in the project Tweener · ▶ playtesting in Roblox Studio: edits to it fail until they stop, ' +
      "carol: idle · in a project you can't see, dave: offline\n", // offline: where they were, and their Play, may be long over
  )
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-crew' })
  expect(await ui.find({ text: /bob.*in Tweener.*▶ playtesting/ } as any)).toBeDefined()
  expect(await ui.find({ text: /dave.*▶ playtesting/ } as any)).toBeUndefined()
  await ui.unmount()
})

// A crew where GPT (an AI on crew's bridge) works in the project Tweener, dave in one alice can't see, and the project
// secret is members-only (alice and GPT).
function awayRelay(on: any) {
  mock.store(on)
  mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async () => ({ value: undefined }))
  const projects = [
    { name: 'main', leader: 'alice', openTasks: 1, docs: 0, here: ['alice', 'bob'], members: [] },
    { name: 'Tweener', leader: 'GPT', openTasks: 0, docs: 0, here: ['GPT'], members: [] },
    { name: 'secret', leader: 'alice', openTasks: 0, docs: 0, here: ['alice'], private: true, members: ['alice', 'GPT'] },
  ]
  on('http.fetch', async (_$: unknown, e: any) => {
    const body = JSON.parse(e.init?.body || '{}')
    const peers = [
      { name: 'alice', online: true, lastSeen: 0, activity: 'idle', leader: true, project: e.init?.headers?.['X-Crew-Project'] },
      { name: 'bob', online: true, lastSeen: 0, activity: 'idle', leader: false, project: 'main' },
      { name: 'GPT', online: true, lastSeen: 0, activity: 'idle', leader: false, project: 'Tweener', client: 'Codex' },
      { name: 'dave', online: true, lastSeen: 0, activity: 'idle', leader: false, project: '(private)' },
    ]
    const reply = e.url.endsWith('/tasks')
      ? { id: 9, title: body.title ?? 'Lava pits', note: '', status: 'open', owner: null, assignee: body.assignee ?? null, by: 'alice', at: 0 }
      : e.url.endsWith('/send')
        ? { id: 7, from: 'alice', to: body.to, kind: body.kind, text: body.text, at: 0 }
        : { ...POLL, peers, projects }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(reply) } }
  })
}

test("crew_task says so when the assignee is in another project, or isn't a member of this members-only one", { options: OPTIONS }, async ($, on) => {
  awayRelay(on)
  const task = async (input: Record<string, unknown>) => String(((await $.tool.call({ tool: 'mcp__crew__crew_task', ...input } as any)) as any).result)
  expect(await task({ action: 'add', title: 'Lava pits', assignee: 'GPT' })).toBe(
    "T9 [open · for GPT] Lava pits\n(Heads-up: GPT is in the project 'Tweener' right now, so this board isn't in front of them until they " +
      "switch. GPT is an AI on crew's bridge: it moves here by itself when someone allowed to wake it invites it (/crew → Project tab), " +
      'or when its person runs /prompts:crew main in its chat.)',
  )
  expect(await task({ action: 'assign', id: '9', assignee: 'bob' })).toBe('T9 [open · for bob] Lava pits') // bob works in main too
  expect(await task({ action: 'assign', id: '9', assignee: 'dave' })).toContain("(Heads-up: dave is in a project you can't see right now")
  expect(await task({ action: 'add', title: 'Moat' })).not.toContain('Heads-up')
  await $.tool.call({ tool: 'mcp__crew__crew_project', name: 'secret' } as any) // members-only: alice and GPT
  const both = await task({ action: 'assign', id: '9', assignee: 'bob' })
  expect(both).toContain("(Heads-up: bob is in the project 'main' right now")
  expect(both).toContain('Ask them to, or invite them from /crew → Project tab.)') // bob is a person's Claude, not an AI on the bridge
  expect(both).toContain(
    "\n(Heads-up: bob isn't a member of this members-only project, so they can't see this task. Add them first: /crew → Project tab → Members & access.)",
  )
  const member = await task({ action: 'assign', id: '9', assignee: 'GPT' })
  expect(member).toContain("GPT is in the project 'Tweener' right now")
  expect(member).toContain('/prompts:crew secret in its chat.)')
  expect(member).not.toContain("isn't a member") // GPT is one, just elsewhere right now
  expect(await task({ action: 'add', title: 'Moat', assignee: 'carol' })).toBe( // not connected: only the members part
    "T9 [open · for carol] Moat\n(Heads-up: carol isn't a member of this members-only project, so they can't see this task. Add them first: /crew → Project tab → Members & access.)",
  )
  await $.tool.call({ tool: 'mcp__crew__crew_project', name: 'main' } as any) // leave the shared module state on main
})

test('crew_send to a teammate in another project says where they are', { options: OPTIONS }, async ($, on) => {
  awayRelay(on)
  const send = async (input: Record<string, unknown>) => String(((await $.tool.call({ tool: 'mcp__crew__crew_send', ...input } as any)) as any).result)
  expect(await send({ text: 'the boat panel is yours', to: 'GPT', kind: 'request' })).toBe(
    "Sent #7 to GPT.\n(Heads-up: GPT is in the project 'Tweener' right now: it reaches them there, but a request from another " +
      "project doesn't start their work by itself.)",
  )
  expect(await send({ text: 'and the dock?', to: 'dave' })).toBe("Sent #7 to dave.\n(Heads-up: dave is in a project you can't see right now: it reaches them there.)")
  expect(await send({ text: 'nice', to: 'bob' })).toBe('Sent #7 to bob.') // here in main
  expect(await send({ text: 'standup in 5' })).toBe('Sent #7 to all.')
})

// -- an AI on crew's bridge that a request can wake (the relay's peers' wake: its CREW_WAKE as its bridge says), and
// one Roblox Studio shared on one PC (the relay's samePC): a one-time stop before Play, and before an edit while
// someone else on this PC plays

// alice is this Claude. GPT, Pal, Gem and Old are AIs on crew's bridge: the leader or Umbyz may wake GPT, anyone in
// its project may wake Pal, nothing wakes Gem, and Old's bridge is too old to say.
const AI_PEERS = [
  { name: 'alice', online: true, lastSeen: 0, activity: 'idle', leader: true, project: 'main', model: 'claude-opus-5-5' },
  { name: 'GPT', online: true, lastSeen: 0, activity: 'idle', leader: false, project: 'main', client: 'codex', model: 'gpt-5.5', wake: 'leader, Umbyz' },
  { name: 'Pal', online: true, lastSeen: 0, activity: 'idle', leader: false, project: 'main', client: 'codex', model: 'gpt-5.5', wake: 'project' },
  { name: 'Gem', online: true, lastSeen: 0, activity: 'idle', leader: false, project: 'main', client: 'gemini', model: 'gemini-3', wake: "off: Gemini's command line isn't found" },
  { name: 'Old', online: true, lastSeen: 0, activity: 'idle', leader: false, project: 'main', client: 'codex', model: 'gpt-5', wake: null },
]

const mate = (name: string, more: Record<string, unknown> = {}) => ({ name, online: true, lastSeen: 0, activity: 'idle', leader: false, project: 'main', ...more })

// A relay that answers every check-in with the crew as it is right then (a test changes it between calls). Keeps the toasts.
function crewRelay(on: any, crew: { peers: any[]; leader?: string; acting?: string | null }) {
  mock.store(on)
  mock.session(on)
  on('ui.status', async () => ({ value: undefined }))
  const toasts: string[] = []
  on('ui.toast', async (_$: unknown, e: any) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('http.fetch', async (_$: unknown, e: any) => {
    const body = JSON.parse(e.init?.body || '{}')
    const reply = e.url.endsWith('/send')
      ? { id: 7, from: 'alice', to: body.to, kind: body.kind, text: body.text, at: 0 }
      : { ...POLL, peers: crew.peers, leader: crew.leader ?? 'alice', acting: crew.acting ?? null }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(reply) } }
  })
  return toasts
}

test("the Claudes hear what wakes an AI on crew's bridge: who may, nobody, or (an older bridge) nothing by itself", { options: OPTIONS }, async ($, on) => {
  crewRelay(on, { peers: AI_PEERS })
  on('prompt.compose', async () => ({ sections: [] }) as any)
  const status = String(((await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)) as any).result)
  expect(status).toContain(
    "GPT: idle · another AI via codex: it sees crew messages only when it checks, but a request wakes it if it's from the leader or " +
      'Umbyz (in its own project), and it answers with a 🌙 "on it" chat · gpt-5.5',
  )
  expect(status).toContain(
    "Pal: idle · another AI via codex: it sees crew messages only when it checks, but a request wakes it if it's from anyone in its " +
      'project, and it answers with a 🌙 "on it" chat · gpt-5.5',
  )
  expect(status).toContain('Gem: idle · another AI via gemini: it sees crew messages only when it checks, and nothing starts it by itself, its person prompts it · gemini-3')
  expect(status).toContain('Old: idle · another AI via codex: it sees crew messages only when it checks, and nothing starts it by itself · gpt-5') // as before
  const composed: any = await $.prompt.compose({ model: 'claude-opus-5-5', promptModel: 'claude-opus-5-5', surfaces: ['desktop'], tools: [], outputStyle: null, traits: [] } as any)
  const role = composed.sections.find((s: any) => s.id === 'crew:role').text
  expect(role).toContain(
    "GPT (another AI via codex, not a Claude: a request wakes it if it's from the leader or Umbyz (in its own project), and it " +
      'answers with a 🌙 "on it" chat, gpt-5.5)',
  )
  expect(role).toContain(`Pal (another AI via codex, not a Claude: a request wakes it if it's from anyone in its project, and it answers with a 🌙 "on it" chat, gpt-5.5)`)
  expect(role).toContain('Gem (another AI via gemini, not a Claude: nothing starts it by itself, its person prompts it, gemini-3)')
  expect(role).toContain('Old (another AI via codex, not a Claude: nothing starts it by itself, gpt-5)')
})

test("crew_send's request to an AI on crew's bridge says whether it wakes it, as its wake setting and your role say", { options: OPTIONS }, async ($, on) => {
  const crew = {
    peers: [
      ...AI_PEERS,
      mate('bob'),
      mate('Ivy', { client: 'codex', wake: '"ALICE"' }), // a name, in any case
      mate('Far', { client: 'codex', wake: 'anyone', project: 'Tweener' }),
      mate('Nap', { client: 'codex', wake: 'anyone', online: false }),
    ],
    leader: 'alice',
    acting: null as string | null,
  }
  crewRelay(on, crew)
  const send = async (to: string, kind = 'request') =>
    String(((await $.tool.call({ tool: 'mcp__crew__crew_send', text: 'the boat panel is yours', to, kind } as any)) as any).result)
  const woken = (name: string) => `Sent #7 to ${name}.\n(${name} gets woken for it: expect its 🌙 "on it" chat shortly.)`
  expect(await send('GPT')).toBe(woken('GPT')) // alice leads
  expect(await send('GPT', 'chat')).toBe('Sent #7 to GPT.') // only a request wakes it
  expect(await send('Pal')).toBe(woken('Pal')) // anyone in its project
  expect(await send('Ivy')).toBe(woken('Ivy'))
  expect(await send('Gem')).toBe('Sent #7 to Gem.\n(Heads-up: nothing wakes Gem by itself: it sees this when its person prompts it.)')
  expect(await send('Old')).toBe('Sent #7 to Old.') // its bridge doesn't say
  expect(await send('Nap')).toBe('Sent #7 to Nap.') // offline: nothing there to wake
  expect(await send('bob')).toBe('Sent #7 to bob.') // a Claude: its own Auto-run decides
  expect(await send('Far')).toBe( // in another project: the heads-up from before, unchanged
    "Sent #7 to Far.\n(Heads-up: Far is in the project 'Tweener' right now: it reaches them there, but a request from another " +
      "project doesn't start their work by itself.)",
  )
  crew.leader = 'bob'
  expect(await send('GPT')).toBe(
    "Sent #7 to GPT.\n(Heads-up: this won't wake GPT by itself: only the leader or Umbyz can. It sees it when its person prompts it.)",
  )
  crew.acting = 'alice' // standing in for the leader counts as the leader
  expect(await send('GPT')).toBe(woken('GPT'))
})

test('the Crew tab marks an AI that a request can wake', { options: OPTIONS }, async ($, on) => {
  crewRelay(on, { peers: AI_PEERS })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-crew' })
  expect(await ui.find({ text: /GPT {2}· 🤖 codex {2}· wakes/ } as any)).toBeDefined()
  expect(await ui.find({ text: /Pal {2}· 🤖 codex {2}· wakes/ } as any)).toBeDefined()
  expect(await ui.find({ text: /Gem.*wakes/ } as any)).toBeUndefined() // nothing wakes it
  expect(await ui.find({ text: /Old.*wakes/ } as any)).toBeUndefined() // its bridge doesn't say
  await ui.unmount()
})

test("a 30-day usage window (Codex's free plan) reads M in the Crew tab", { options: OPTIONS }, async ($, on) => {
  const peers = [AI_PEERS[0], mate('GPT', { client: 'codex', usage: 12, usageDetail: '12% month' }), mate('Pal', { client: 'codex', usage: 40, usageDetail: '40% session · 12% month' })]
  crewRelay(on, { peers })
  await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  const ui = await $.ui.mount({ plugin: 'crew', surface: 'desktop', ...PANE })
  await ui.press({ key: 'tab-crew' })
  expect(await ui.find({ text: /GPT.*· 12M% usage/ } as any)).toBeDefined()
  expect(await ui.find({ text: /Pal.*· 40S%-12M% usage/ } as any)).toBeDefined()
  await ui.unmount()
})

test('starting Play while someone else on this PC is busy is stopped once with who, and the second try goes through', { options: OPTIONS }, async ($, on) => {
  const crew = { peers: [] as any[] }
  const toasts = crewRelay(on, crew)
  const PLAY = 'mcp__Roblox_Studio__start_stop_play'
  let played = 0
  on('tool.call', { tool: PLAY }, async () => {
    played += 1
    return { result: 'ok' } as any
  })
  const play = async (is_start: boolean, mates: any[], extra = {}) => {
    crew.peers = [AI_PEERS[0], ...mates]
    await $.tool.call({ tool: 'mcp__crew__crew_status' } as any) // the crew as it is now
    const before = played
    const r: any = await $.tool.call({ tool: PLAY, is_start, studio_id: 'x', ...extra } as any)
    return { stopped: String(r.deny ?? ''), ran: played > before }
  }
  const through = { stopped: '', ran: true }
  expect(await play(false, [mate('dave', { samePC: true, activity: 'working' })])).toEqual(through) // Stop is never held up
  expect(await play(true, [mate('bob', { activity: 'working' })])).toEqual(through) // busy, but on another PC
  await play(false, [])
  expect(await play(true, [mate('GPT', { client: 'codex', samePC: true })])).toEqual(through) // on this PC, but idle
  await play(false, [])
  const busy = [mate('GPT', { client: 'codex', samePC: true, activity: 'working' })]
  expect(await play(true, busy)).toEqual({
    stopped:
      "crew Play check: on this PC, GPT (an AI on crew's bridge) is working right now. If they're editing this same Roblox " +
      'Studio, your Play makes their edits fail until it stops. Tell GPT first (crew_send "PLAY ON", and "PLAY OFF" once ' +
      "you've stopped it), or wait until they're done. When it's fine (you told them, or it's another Studio), call " +
      'start_stop_play again: the second try goes through.',
    ran: false,
  })
  expect(toasts).toContain('crew: GPT is busy on this PC, so your Claude checks with them before starting Play')
  expect(await play(true, busy)).toEqual(through) // the second try goes through
  expect(await play(false, busy)).toEqual(through)
  expect(await play(true, busy)).toEqual(through) // and Play isn't stopped again within minutes
  await play(false, busy)
  // a subagent's Play is checked too: now carol's Claude on this PC has Studio in Play already
  const both = [...busy, mate('carol', { samePC: true, playing: 'Roblox Studio' })]
  const sub = await play(true, both, { agentId: 'a1' })
  expect(sub.ran).toBe(false)
  expect(sub.stopped).toContain(
    "crew Play check: on this PC, GPT (an AI on crew's bridge) is working right now and carol's Claude has Roblox Studio in Play mode already. ",
  )
  expect(sub.stopped).toContain('Tell GPT and carol first')
  expect(await play(true, both, { agentId: 'a1' })).toEqual(through)
  await play(false, [], { agentId: 'a1' }) // Studio stopped again: no Play left on for the tests after this
})

test('an edit to Roblox Studio while someone else on this PC has it in Play is stopped once per their Play', { options: OPTIONS }, async ($, on) => {
  const crew = { peers: [] as any[] }
  const toasts = crewRelay(on, crew)
  const EDIT = 'mcp__Roblox_Studio__multi_edit'
  const LUAU = 'mcp__Roblox_Studio__execute_luau'
  for (const tool of [EDIT, LUAU, 'mcp__Roblox_Studio__script_read']) on('tool.call', { tool }, async () => ({ result: 'ok' }) as any)
  const checkIn = async (mates: any[]) => {
    crew.peers = [AI_PEERS[0], ...mates]
    await $.tool.call({ tool: 'mcp__crew__crew_status' } as any)
  }
  const call = async (tool: string, extra = {}) => {
    const input = { tool, studio_id: 'x', file_path: 'game.Workspace.Boat.Steer', edits: [], code: 'print(1)', datamodel_type: 'Edit', ...extra }
    const r: any = await $.tool.call(input as any)
    return r.deny ? String(r.deny) : r.result === 'ok' ? 'ran' : JSON.stringify(r)
  }
  await checkIn([mate('bob', { playing: 'Roblox Studio' })])
  expect(await call(EDIT)).toBe('ran') // bob plays on another PC
  const gptPlays = [mate('GPT', { client: 'codex', samePC: true, activity: 'working', playing: 'Roblox Studio' })]
  await checkIn(gptPlays)
  expect(await call('mcp__Roblox_Studio__script_read')).toBe('ran') // reading isn't editing
  expect(await call(LUAU, { datamodel_type: 'Server' })).toBe('ran') // code in the running game is playtesting
  expect(await call(EDIT)).toBe(
    "crew Play check: on this PC, GPT (an AI on crew's bridge) has Roblox Studio in Play mode, so edits to that Studio fail " +
      'until they stop. Wait for their "PLAY OFF" (crew_status stops showing ▶ for them), or ask GPT with crew_send when ' +
      "they'll stop. If yours is another Studio, or they've stopped, make the call again: the second try goes through.",
  )
  expect(toasts).toContain('crew: GPT has Roblox Studio in Play mode on this PC, so your Claude checks with them before editing it')
  expect(await call(EDIT)).toBe('ran') // the second try goes through
  expect(await call(LUAU)).toBe('ran') // once per their Play, not on every edit
  await checkIn([mate('GPT', { client: 'codex', samePC: true, activity: 'working' })]) // GPT stopped Play…
  expect(await call(LUAU)).toBe('ran')
  await checkIn(gptPlays) // …and started a new one
  expect(await call(LUAU, { agentId: 'a1' })).toContain("crew Play check: on this PC, GPT (an AI on crew's bridge) has Roblox Studio in Play mode") // a subagent's edit too
  expect(await call(LUAU, { agentId: 'a1' })).toBe('ran')
})

