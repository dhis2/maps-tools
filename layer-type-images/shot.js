// Saves the layer type images, or a sheet of them, as PNG files through headless Chrome.
//
//   node --experimental-websocket shot.js images [scene ...] [--scale=2] [--out=out/images]
//   node --experimental-websocket shot.js page <file.html> <width>x<height> [--scale=2] [--out=out/<name>.png]
//
// "images" renders render.html scenes, all ten by default, each to <out>/<scene>.png.
// "page" captures one page of this folder once it sets window.ready.

const { spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const TILE = [256, 256]
const DETAILS = [288, 160]
const TYPES = [
    'thematic',
    'events',
    'trackedentities',
    'facilities',
    'orgunits',
]
const SCENES = Object.fromEntries(
    TYPES.flatMap((t) => [
        [t, TILE],
        [`${t}-details`, DETAILS],
    ])
)
const PORT = 9334
const CHROME = process.env.CHROME || 'google-chrome'

const parseArgs = (argv) => {
    const args = { _: [] }
    argv.forEach((arg) => {
        if (!arg.startsWith('--')) {
            args._.push(arg)
            return
        }
        const [key, value = true] = arg.slice(2).split('=')
        args[key] = value
    })
    return args
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const getJobs = (args) => {
    const [mode, ...rest] = args._
    if (mode === 'images') {
        const out = args.out || 'out/images'
        const names = rest.length ? rest : Object.keys(SCENES)
        return names.map((name) => {
            if (!SCENES[name]) {
                throw new Error(
                    `Unknown scene ${name}: ${Object.keys(SCENES).join(', ')}`
                )
            }
            const [w, h] = SCENES[name]
            return {
                url: `render.html?s=${name}&w=${w}&h=${h}`,
                w,
                h,
                file: path.join(out, `${name}.png`),
            }
        })
    }
    if (mode === 'page' && rest.length === 2) {
        const [page, size] = rest
        const [w, h] = size.split('x').map(Number)
        const name = path.basename(page.split('?')[0], '.html')
        return [{ url: page, w, h, file: args.out || `out/${name}.png` }]
    }
    throw new Error(
        'Usage: shot.js images [scene ...] | shot.js page <file.html> <width>x<height>'
    )
}

const connect = async () => {
    for (let i = 0; i < 50; i++) {
        await sleep(200)
        try {
            const targets = await (
                await fetch(`http://127.0.0.1:${PORT}/json`)
            ).json()
            const page = targets.find((t) => t.type === 'page')
            if (page) {
                const ws = new WebSocket(page.webSocketDebuggerUrl)
                await new Promise((r) => ws.addEventListener('open', r))
                return ws
            }
        } catch {
            // Chrome not listening yet
        }
    }
    throw new Error(`Chrome did not start on port ${PORT}`)
}

const main = async () => {
    const args = parseArgs(process.argv.slice(2))
    const jobs = getJobs(args)
    const scale = Number(args.scale || 2)
    const chrome = spawn(CHROME, [
        '--headless=new',
        // WebGL in headless Chrome, for the basemap
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--hide-scrollbars',
        '--allow-file-access-from-files',
        `--remote-debugging-port=${PORT}`,
        `--user-data-dir=${path.join(__dirname, '.chrome')}`,
        'about:blank',
    ])
    try {
        const ws = await connect()
        let id = 0
        const pending = {}
        ws.addEventListener('message', ({ data }) => {
            const msg = JSON.parse(data)
            if (msg.id && pending[msg.id]) {
                pending[msg.id](msg.result)
            }
        })
        const send = (method, params = {}) =>
            new Promise((resolve) => {
                pending[++id] = resolve
                ws.send(JSON.stringify({ id, method, params }))
            })
        const evaluate = async (expression) =>
            (await send('Runtime.evaluate', { expression }))?.result?.value

        for (const job of jobs) {
            await send('Emulation.setDeviceMetricsOverride', {
                width: job.w,
                height: job.h,
                deviceScaleFactor: scale,
                mobile: false,
            })
            await send('Page.navigate', {
                url: `file://${path.join(__dirname, job.url)}`,
            })
            await sleep(300)
            let ready = false
            for (let i = 0; i < 300 && !ready; i++) {
                await sleep(200)
                ready = await evaluate('window.ready === true')
            }
            // Lets the last map tiles and images paint
            await sleep(400)
            const title = await evaluate('document.title')
            if (!ready || title.startsWith('ERROR')) {
                throw new Error(`${job.url}: ${ready ? title : 'not ready'}`)
            }
            const shot = await send('Page.captureScreenshot', {
                format: 'png',
                clip: { x: 0, y: 0, width: job.w, height: job.h, scale: 1 },
            })
            fs.mkdirSync(path.dirname(job.file), { recursive: true })
            fs.writeFileSync(job.file, Buffer.from(shot.data, 'base64'))
            console.log(job.file)
        }
        ws.close()
    } finally {
        chrome.kill()
    }
}

main().catch((e) => {
    console.error(e.message)
    process.exit(1)
})
