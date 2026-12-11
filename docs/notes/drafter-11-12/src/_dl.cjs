const fs=require('fs')
const V='16.24.1'
async function get(u){for(let i=0;i<4;i++){try{const r=await fetch(u,{signal:AbortSignal.timeout(20000)});if(r.ok)return Buffer.from(await r.arrayBuffer());if(r.status===404)return null}catch(e){}}return null}
async function pool(items,fn,n=8){let i=0;await Promise.all(Array.from({length:n},async()=>{while(i<items.length){const x=items[i++];await fn(x)}}))}
;(async()=>{
 let ch
 if(fs.existsSync('src/champs.json'))ch=require('./champs.json').champs
 else{const j=JSON.parse((await get(`https://ddragon.leagueoflegends.com/cdn/${V}/data/fr_FR/champion.json`)).toString());ch=Object.values(j.data).map(c=>({id:c.id,name:c.name,tags:c.tags,key:c.key}));fs.writeFileSync('src/champs.json',JSON.stringify({version:V,champs:ch}))}
 await pool(ch,async c=>{const f=`img/icon/${c.id}.png`;if(fs.existsSync(f)&&fs.statSync(f).size>500)return;const b=await get(`https://ddragon.leagueoflegends.com/cdn/${V}/img/champion/${c.id}.png`);if(b)fs.writeFileSync(f,b);else console.log('miss icon',c.id)})
 const sp=['Azir','Vi','KaiSa','Rell','Ahri','Viego','Jinx','Nautilus','Orianna','Sejuani','Ashe','Braum','Jax','Ornn','Syndra','Leona','Xayah','Rakan','Corki','Maokai','Zed','Sylas','Taliyah','Lucian','Nami','Renekton','Camille','Ekko','Varus','Alistar','Gwen','LeeSin']
 await pool(sp,async id=>{const f=`img/splash/${id}.jpg`;if(fs.existsSync(f)&&fs.statSync(f).size>500)return;const b=await get(`https://ddragon.leagueoflegends.com/cdn/img/champion/centered/${id}_0.jpg`);if(b)fs.writeFileSync(f,b);else console.log('miss splash',id)})
 console.log(ch.length,fs.readdirSync('img/icon').length,fs.readdirSync('img/splash').length)
})()
