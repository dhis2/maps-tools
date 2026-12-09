// Fetches the real data the layer type images draw, and builds data.js for render.html.
//
//   node fetch-data.js              fetch into input/ and icons/, then build data.js
//   node fetch-data.js --offline    build data.js from input/ only
//
// Read-only requests. Server: --baseUrl, DHIS2_BASE_URL or maps-app-43-1;
// account: DHIS2_USERNAME and DHIS2_PASSWORD, admin and district by default.

const fs = require('node:fs')
const path = require('node:path')

const BO = 'O6uvpzGd5pu'
const ANC_1_COVERAGE = 'Uvn6LCg7dVU'
const FACILITY_TYPE = 'J5jldMd8OHv'

const INPUT = path.join(__dirname, 'input')
const ICONS = path.join(__dirname, 'icons')

const REQUESTS = {
    'bo-chiefdoms.geojson': `/api/organisationUnits.geojson?level=3&parent=${BO}`,
    'bo-facilities.geojson': `/api/organisationUnits.geojson?level=4&parent=${BO}`,
    'anc-1-coverage.json': `/api/analytics?dimension=dx:${ANC_1_COVERAGE}&dimension=ou:${BO};LEVEL-3&filter=pe:LAST_12_MONTHS`,
    'facility-type.json': `/api/organisationUnitGroupSets/${FACILITY_TYPE}?fields=name,organisationUnitGroups[id,name,symbol]`,
}

const parseArgs = (argv) =>
    Object.fromEntries(
        argv
            .filter((arg) => arg.startsWith('--'))
            .map((arg) => {
                const [key, value = true] = arg.slice(2).split('=')
                return [key, value]
            })
    )

const fetchAll = async (baseUrl) => {
    const username = process.env.DHIS2_USERNAME || 'admin'
    const password = process.env.DHIS2_PASSWORD || 'district'
    const headers = {
        Authorization:
            'Basic ' +
            Buffer.from(`${username}:${password}`).toString('base64'),
    }
    const get = async (urlPath) => {
        const res = await fetch(`${baseUrl}${urlPath}`, { headers })
        if (!res.ok) {
            throw new Error(`GET ${urlPath} failed with status ${res.status}`)
        }
        return res
    }

    fs.mkdirSync(INPUT, { recursive: true })
    for (const [file, urlPath] of Object.entries(REQUESTS)) {
        const json = await (await get(urlPath)).json()
        // Coordinates one per line would make the boundaries hard to diff
        const indent = file.endsWith('.geojson') ? 0 : 2
        fs.writeFileSync(
            path.join(INPUT, file),
            JSON.stringify(json, null, indent) + '\n'
        )
        console.log(`input/${file}`)
    }

    // The facility type icons, as the server serves them to the Facilities layer
    fs.mkdirSync(ICONS, { recursive: true })
    const groupSet = readInput('facility-type.json')
    for (const { symbol } of groupSet.organisationUnitGroups) {
        const res = await get(`/images/orgunitgroup/${symbol}`)
        fs.writeFileSync(
            path.join(ICONS, symbol),
            Buffer.from(await res.arrayBuffer())
        )
        console.log(`icons/${symbol}`)
    }
}

const readInput = (file) =>
    JSON.parse(fs.readFileSync(path.join(INPUT, file), 'utf8'))

const build = () => {
    const chiefdoms = readInput('bo-chiefdoms.geojson').features.map((f) => ({
        id: f.id,
        name: f.properties.name,
        geometry: f.geometry,
    }))
    const facilities = readInput('bo-facilities.geojson')
        .features.filter((f) => f.geometry?.type === 'Point')
        .map((f) => ({
            name: f.properties.name,
            parent: f.properties.parent,
            c: f.geometry.coordinates,
        }))
    const analytics = readInput('anc-1-coverage.json')
    const ou = analytics.headers.findIndex((h) => h.name === 'ou')
    const value = analytics.headers.findIndex((h) => h.name === 'value')
    const anc = Object.fromEntries(
        analytics.rows.map((row) => [row[ou], Number(row[value])])
    )

    fs.writeFileSync(
        path.join(__dirname, 'data.js'),
        `window.DATA = ${JSON.stringify({ chiefdoms, facilities, anc })}\n`
    )
    console.log(
        `data.js: ${chiefdoms.length} chiefdoms, ${facilities.length} facilities, ${
            Object.keys(anc).length
        } ANC 1 Coverage values`
    )
}

const main = async () => {
    const args = parseArgs(process.argv.slice(2))
    if (!args.offline) {
        const baseUrl = (
            args.baseUrl ||
            process.env.DHIS2_BASE_URL ||
            'https://dev.im.dhis2.org/maps-app-43-1'
        ).replace(/\/$/, '')
        await fetchAll(baseUrl)
    }
    build()
}

main().catch((e) => {
    console.error(e.message)
    process.exit(1)
})
