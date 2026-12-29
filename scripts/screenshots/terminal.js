'use strict';

/*
 * Photographs a terminal program: it runs in a pseudo-terminal (pty-host.py, needs python3), with
 * xterm.js in a browser page as the terminal. Keys go in through the page, as from a keyboard.
 *
 * The font comes with the script, so a shot looks the same on every machine.
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { sleep, waitFor } = require('./lib');

const FONT = 'IBM Plex Mono';
// 96 columns of this size are as wide as the text column of a docs page
const FONT_SIZE = 14;
// The program has nothing more to draw when it was silent for this long
const QUIET = 250;

/** The empty page the terminal is opened in */
async function preparePage(page) {
    const font = fs.readFileSync(require.resolve('@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2')).toString('base64');
    await page.setContent(
        `<!doctype html><style>
            @font-face { font-family: '${FONT}'; src: url(data:font/woff2;base64,${font}) }
            body { margin: 0; background: #000 }
            .xterm { width: fit-content }
        </style><div id="screen"></div>`
    );
    // The headless browser leaves the scale out of this measure, and xterm.js would shrink its canvas to it
    await page.evaluate(() => delete ResizeObserverEntry.prototype.devicePixelContentBoxSize);
    await page.addStyleTag({ path: require.resolve('@xterm/xterm/css/xterm.css') });
    for (const name of ['@xterm/xterm', '@xterm/addon-webgl', '@xterm/addon-unicode-graphemes']) {
        await page.addScriptTag({ path: require.resolve(name) });
    }
}

/** Opens the terminal in the page. Runs in the page */
async function openTerminal({ cols, rows, font, size }) {
    await document.fonts.load(`${size}px '${font}'`, 'a');
    const term = new window.Terminal({
        cols,
        rows,
        fontFamily: `'${font}', monospace`,
        fontSize: size,
        allowProposedApi: true,
        // draws lines and blocks itself, without gaps between the cells
        customGlyphs: true,
        // on a Mac, Option types special characters otherwise
        macOptionIsMeta: true,
        cursorBlink: false,
        scrollback: 0
    });
    window.term = term;
    term.open(document.getElementById('screen'));
    term.loadAddon(new window.WebglAddon.WebglAddon(true));
    term.loadAddon(new window.UnicodeGraphemesAddon.UnicodeGraphemesAddon());
    term.onData(data => window.sendKeys(data));
    term.onBinary(data => window.sendKeys(data));
    term.focus();
}

/**
 * Paints the shades (light, medium and dark blocks) as the plain color they look like. They are
 * patterns of single pixels, which turn into stripes when an image is scaled. Runs in the page
 */
function smoothShades() {
    const { term } = window;
    const screen = document.querySelector('.xterm-screen');
    screen.querySelector('.shades')?.remove();
    const { width, height } = screen.getBoundingClientRect();
    const layer = document.createElement('canvas');
    layer.className = 'shades';
    layer.width = width * devicePixelRatio;
    layer.height = height * devicePixelRatio;
    layer.style.cssText = `position: absolute; inset: 0; width: ${width}px; height: ${height}px; z-index: 10; pointer-events: none`;
    const pen = layer.getContext('2d');
    const cellWidth = layer.width / term.cols;
    const cellHeight = layer.height / term.rows;
    for (let y = 0; y < term.rows; y++) {
        for (let x = 0; x < term.cols; x++) {
            const cell = term.buffer.active.getLine(y).getCell(x);
            const share = ' ░▒▓'.indexOf(cell.getChars() || ' ') / 4;
            if (share > 0) {
                const part = shift => Math.round(((cell.getFgColor() >> shift) & 255) * share + ((cell.getBgColor() >> shift) & 255) * (1 - share));
                pen.fillStyle = `rgb(${part(16)}, ${part(8)}, ${part(0)})`;
                pen.fillRect(x * cellWidth, y * cellHeight, cellWidth, cellHeight);
            }
        }
    }
    screen.append(layer);
}

class Terminal {
    constructor(camera, page, child) {
        Object.assign(this, { camera, page, child });
        this.lastOutput = Date.now();
        this.errors = '';
    }

    /**
     * Starts a program
     * @param {Camera} camera - Whose browser is used, and which saves the shots
     * @param {string[]} program - The program and its arguments
     * @param {Object} opts - cols, rows, cwd, env
     */
    static async open(camera, program, { cols = 96, rows = 30, cwd, env = {} }) {
        const page = await camera.page.context().newPage();
        await page.setViewportSize({ width: cols * 12, height: rows * 24 });
        await preparePage(page);
        // Nothing of the terminal this script runs in gets into a shot
        const clean = { PATH: process.env.PATH, LANG: 'C.UTF-8', TERM: 'xterm-256color', COLORTERM: 'truecolor', TZ: 'Europe/Tallinn' };
        const child = spawn('python3', [path.join(__dirname, 'pty-host.py'), String(cols), String(rows), ...program], { cwd, env: { ...clean, ...env } });
        const terminal = new Terminal(camera, page, child);
        await page.exposeFunction('sendKeys', data => {
            child.stdin.write(data);
        });
        await page.evaluate(openTerminal, { cols, rows, font: FONT, size: FONT_SIZE });

        // One write after another, because the calls do not promise to arrive in order
        let queue = Promise.resolve();
        child.stdout.on('data', data => {
            terminal.lastOutput = Date.now();
            queue = queue
                .then(() => page.evaluate(text => window.term.write(Uint8Array.from(atob(text), char => char.charCodeAt(0))), data.toString('base64')))
                .catch(() => {});
        });
        child.stderr.on('data', data => (terminal.errors += data));
        return terminal;
    }

    /** The screen as text, one string for each row */
    async lines() {
        return this.page.evaluate(() => {
            const { term } = window;
            return Array.from({ length: term.rows }, (_, y) =>
                Array.from({ length: term.cols }, (__, x) => term.buffer.active.getLine(y).getCell(x).getChars().charAt(0) || ' ').join('')
            );
        });
    }

    async shows(text) {
        return (await this.lines()).some(line => line.includes(text));
    }

    /** Waits until a text is on the screen, and nothing more is drawn */
    async waitFor(text) {
        try {
            await waitFor(`"${text}"`, () => this.shows(text), { timeout: 10000, interval: 50 });
        } catch (err) {
            throw new Error(`${err.message}\n${(await this.lines()).join('\n')}\n${this.errors}`);
        }
        await this.settle();
    }

    async settle() {
        await waitFor('the program to finish drawing', () => Date.now() - this.lastOutput > QUIET, { timeout: 10000, interval: 20 });
    }

    /** Presses keys by their Playwright names, such as F10, Alt+x or ArrowDown */
    async press(...keys) {
        for (const key of keys) {
            await this.page.keyboard.press(key);
            await sleep(60);
            await this.settle();
        }
    }

    async type(text) {
        await this.page.keyboard.type(text);
        await sleep(60);
        await this.settle();
    }

    /** The cells of the frame that has this title */
    async frame(title) {
        const lines = await this.lines();
        const y = lines.findIndex(line => line.includes(` ${title}`) && /[═─]/.test(line));
        const line = lines[y] || '';
        const at = line.indexOf(` ${title}`);
        const left = Math.max(line.lastIndexOf('╔', at), line.lastIndexOf('┌', at));
        const right = [...line].findIndex((char, i) => i > at && '╗┐'.includes(char));
        const bottom = lines.findIndex((other, i) => i > y && '╚└'.includes(other[left] || ' '));
        if (y < 0 || left < 0 || right < 0 || bottom < 0) {
            throw new Error(`There is no frame with the title "${title}":\n${lines.join('\n')}`);
        }
        return { x: left, y, width: right - left + 1, height: bottom - y + 1 };
    }

    /**
     * Saves the screen, or the window or dialog with a title
     * @param {string} file
     * @param {Object} [opts] - frame: the title
     */
    async save(file, { frame } = {}) {
        const { page } = this;
        await this.settle();
        await page.evaluate(smoothShades);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const screen = await page.locator('.xterm-screen').boundingBox();
        let clip = screen;
        if (frame) {
            const { cols, rows } = await page.evaluate(() => ({ cols: window.term.cols, rows: window.term.rows }));
            const area = await this.frame(frame);
            const [width, height] = [screen.width / cols, screen.height / rows];
            clip = { x: area.x * width, y: area.y * height, width: area.width * width, height: area.height * height };
        }
        await this.camera.write(file, await page.screenshot({ clip }), clip);
        await page.evaluate(() => document.querySelector('.shades').remove());
    }

    async close() {
        const ended = new Promise(resolve => this.child.once('close', resolve));
        this.child.stdin.end();
        await ended;
        await this.page.close();
    }
}

module.exports = { Terminal };
