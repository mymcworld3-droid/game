// Run against the local server: node server.js, then node tests/responsive-smoke.cjs.
// Playwright and Chromium are required.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const shot = name => join(tmpdir(),name);
const BASE = process.env.TEST_URL || 'http://127.0.0.1:3000';
const sizes = [{width:1440,height:900},{width:390,height:844},{width:844,height:390},{width:320,height:568}];
const games = [
    ['tictactoe','#tictactoe-board','.tictactoe-cell[data-index="0"]','.mark-o'],
    ['gomoku','#gomoku-board','.gomoku-cell[data-index="0"]','.gomoku-piece'],
    ['hexgomoku','#hex-viewport','.hex-cell.valid','.hex-piece'],
    ['dotsandboxes','#dab-board','#dab-h-0','.p1-line']
];
(async () => {
    const browser = await chromium.launch({...(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH}: {}),headless:true,args:['--no-sandbox']});
    const errors = [];
    const makePage = async (viewport) => {
        const p = await browser.newPage({viewport});
        p.on('pageerror',e=>errors.push(e.message));
        await p.goto(BASE);
        await p.waitForSelector('#connection-status.connected');
        await p.waitForSelector('.game-card',{state:'attached'});
        return p;
    };
    const login = async p => { await p.click('#btn-guest-login'); await p.waitForSelector('#lobby-screen',{state:'visible'}); };
    const noOverflow = async p => assert(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1),'horizontal page overflow');
    const fits = async (p, selector) => {
        const bounds=await p.locator(selector).boundingBox();
        assert(bounds && bounds.width > 0 && bounds.height > 0,selector+' not visible');
        assert(bounds.x >= -1 && bounds.x+bounds.width <= (await p.viewportSize()).width+1,selector+' horizontal clipping '+JSON.stringify(bounds));
        if(selector !== '#hex-viewport') assert(Math.abs(bounds.width-bounds.height)<2,selector+' not square '+JSON.stringify(bounds));
        assert(await p.locator('#leave-game-btn').isVisible(),'return button unavailable');
    };
    try {
        const a=await makePage(sizes[0]);
        const b=await makePage(sizes[1]);
        const c=await makePage(sizes[2]);
        for(const size of sizes) {
            await a.setViewportSize(size);
            await noOverflow(a);
            await a.click('#tab-register');
            await a.locator('#btn-register').scrollIntoViewIfNeeded();
            await a.click('#tab-guest');
        }
        await a.setViewportSize(sizes[0]);
        await a.screenshot({path:shot('game-login.png')});
        await Promise.all([login(a),login(b),login(c)]);
        await a.waitForFunction(()=>document.querySelectorAll('#player-list-ul li').length===3);
        await a.screenshot({path:shot('game-lobby-desktop.png')});
        await b.screenshot({path:shot('game-lobby-mobile.png'),fullPage:true});
        for(const size of sizes) {
            await a.setViewportSize(size); await noOverflow(a);
            assert.equal(await a.locator('.game-card').count(),4);
        }
        for(const [id,board,move,piece] of games) {
            await a.setViewportSize(sizes[0]);
            await a.click('#btn-'+id);
            await a.waitForFunction(()=>document.querySelector('#game-content').textContent.includes('等待對手加入'));
            if(id === 'tictactoe') { await b.locator('.join-btn').first().click(); } else { await b.click('#btn-'+id); }
            await Promise.all([a.waitForSelector(board),b.waitForSelector(board)]);
            await a.click(move); await b.waitForSelector(piece);
            // Spectating must select the correct game (especially hex and regular gomoku).
            await c.locator('.spectate-btn').first().click();
            await c.waitForSelector(board);
            await c.waitForSelector(piece);
            for(const size of sizes) {
                await a.setViewportSize(size); await noOverflow(a); await fits(a,board);
                if(size.width===390) await a.screenshot({path:shot('game-'+id+'-mobile.png')});
                if(size.width===844) await a.screenshot({path:shot('game-'+id+'-landscape.png')});
            }
            await c.click('#leave-game-btn');
            await a.click('#leave-game-btn');
            await b.waitForSelector('#custom-alert-modal',{state:'visible'});
            await b.click('#custom-alert-btn');
            await a.waitForFunction(()=>[...document.querySelectorAll('#player-list-ul small')].every(el=>el.textContent.includes('閒置中')));
            console.log('PASS',id,'pairing, move, spectate, 4 sizes, exit');
        }
        assert.deepEqual(errors,[]); console.log('PASS no runtime page errors, login and lobby responsive');
    } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exit(1);});
