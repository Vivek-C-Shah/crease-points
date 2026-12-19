// Mock-page check for the extractor. Run: npm i jsdom && node mobile/extractor.check.js
const fs=require('fs');const {JSDOM}=require('jsdom');
const html=`<html><head><title>Spartans XI vs Rivals - Scorecard</title></head><body>
<h3>Spartans XI 140/5</h3>
<table><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr>
<tr><td><a href="/player-profile/111/vivek">Vivek Shah</a>
c X b Y</td><td>52</td><td>30</td><td>6</td><td>2</td><td>173</td></tr>
<tr><td>Extras</td><td>5</td><td></td><td></td><td></td><td></td></tr></table>
<p>Did not bat: Kunal Patel, Amit</p>
<table><tr><th>Bowler</th><th>O</th><th>M</th><th>R</th><th>W</th><th>WD</th><th>NB</th></tr>
<tr><td>Z Bowler</td><td>4</td><td>0</td><td>30</td><td>1</td><td>2</td><td>0</td></tr></table>
<h3>Rivals 120/9</h3>
<table><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th></tr>
<tr><td>A
c Sharma b Vivek Shah</td><td>5</td><td>6</td><td>0</td><td>0</td></tr></table>
<table><tr><th>Bowler</th><th>O</th><th>M</th><th>R</th><th>W</th><th>Wd</th><th>Nb</th></tr>
<tr><td><a href="/player-profile/111/vivek">Vivek Shah</a></td><td>3.2</td><td>0</td><td>27</td><td>1</td><td>3</td><td>1</td></tr></table>
</body></html>`;
const dom=new JSDOM(html,{url:"https://cricheroes.com/scorecard/9001/x/y",runScripts:"outside-only"});
Object.defineProperty(dom.window.HTMLElement.prototype,'innerText',{get(){return this.textContent}});
const out=dom.window.eval(fs.readFileSync(process.argv[2] || __dirname + "/scorecard-extractor.js",'utf8'));
console.log(JSON.stringify(JSON.parse(out),null,1));
