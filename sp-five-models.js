/* Modèles descriptifs avant-match : non calibrés et non indépendants. */
(function(root){
  'use strict';
  const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
  const weighted=a=>a.reduce((s,x,i)=>s+x*(a.length-i),0)/(a.length*(a.length+1)/2);
  const median=a=>{const v=[...a].sort((x,y)=>x-y),i=Math.floor(v.length/2);return v.length%2?v[i]:(v[i-1]+v[i])/2;};
  const valid=x=>Number.isInteger(x)&&x>=0&&x<=100;
  function probabilities(lambda){
    if(!Number.isFinite(lambda)||lambda<0||lambda>100)return null;
    const a=[Math.exp(-lambda)];
    for(let k=1;k<=120;k++)a.push(a[k-1]*lambda/k);
    const sum=a.reduce((x,y)=>x+y,0);
    return sum>0?a.map(x=>x/sum):null;
  }
  function scoreDistribution(h,a){
    const hp=probabilities(h),ap=probabilities(a);
    if(!hp||!ap)return null;
    let home=0,draw=0,away=0,over=0;
    for(let i=0;i<hp.length;i++)for(let j=0;j<ap.length;j++){
      const p=hp[i]*ap[j];
      if(i>j)home+=p;else if(i===j)draw+=p;else away+=p;
      if(i+j>2.5)over+=p;
    }
    return {home,draw,away,over};
  }
  function empiricalScores(home,away){
    let h=0,d=0,a=0,over=0;
    for(const x of home)for(const y of away){if(x>y)h++;else if(x===y)d++;else a++;if(x+y>2.5)over++;}
    const n=home.length*away.length;return {home:h/n,draw:d/n,away:a/n,over:over/n};
  }
  function goals(home,away){
    const clean=rows=>(rows||[]).filter(r=>r&&valid(r.gf)&&valid(r.ga)).slice(0,8);
    const h=clean(home),a=clean(away);
    if(h.length<5||a.length<5)return {ready:false,homeCount:h.length,awayCount:a.length,models:[]};
    const hf=h.map(x=>x.gf),ha=h.map(x=>x.ga),af=a.map(x=>x.gf),aa=a.map(x=>x.ga);
    const specs=[
      ['Attaques récentes',mean(hf),mean(af)],
      ['Défenses récentes',mean(aa),mean(ha)],
      ['Attaque et défense combinées',(mean(hf)+mean(aa))/2,(mean(af)+mean(ha))/2],
      ['Forme pondérée récente',(weighted(hf)+weighted(aa))/2,(weighted(af)+weighted(ha))/2]
    ];
    const models=specs.map(([name,x,y])=>({name,...scoreDistribution(x,y)}));
    models.push({name:'Fréquences des buts marqués',...empiricalScores(hf,af)});
    return {ready:true,homeCount:h.length,awayCount:a.length,models};
  }
  // Filtre expérimental : sélection dans le même échantillon que l'évaluation.
  // Il ne démontre ni calibration ni probabilité réelle de réussite.
  function shots(values){
    const a=(values||[]).filter(valid).slice(0,10);
    if(a.length<10)return {ready:false,count:a.length,models:[],reason:'insufficient'};
    const estimates=[
      ['Poisson · moyenne',mean(a)],
      ['Poisson · cinq derniers matchs',mean(a.slice(0,5))],
      ['Poisson · forme pondérée',weighted(a)],
      ['Poisson · médiane',median(a)]
    ];
    let chosen=null;
    for(let n=0;n<=40;n++){
      const line=n+0.5;
      const models=estimates.map(([name,lambda])=>({name,p:1-probabilities(lambda).slice(0,n+1).reduce((x,y)=>x+y,0)}));
      models.push({name:'Fréquence observée',p:a.filter(x=>x>line).length/a.length});
      if(models.every(m=>m.p>=0.80))chosen={line,models};
    }
    if(!chosen)return {ready:false,count:a.length,models:[],reason:'no_agreement'};
    return {ready:true,count:a.length,...chosen};
  }
  // Modèles de rythme simplifiés : supposent un rythme constant jusqu'à 90 min.
  // Aucun n'est validé en direct et ils partagent le même historique.
  function shotsLive(values,current,minute){
    const a=(values||[]).filter(valid).slice(0,10);
    if(a.length<10)return {ready:false,count:a.length,models:[],reason:'insufficient'};
    if(!valid(current)||!Number.isInteger(minute)||minute<10||minute>85)return {ready:false,count:a.length,models:[],reason:'live_unavailable'};
    const remaining=(90-minute)/90, pace=current*90/minute;
    const rates=[['Poisson · moyenne',mean(a)],['Poisson · cinq derniers',mean(a.slice(0,5))],['Poisson · pondération récente',weighted(a)],['Poisson · médiane',median(a)],['Poisson · rythme actuel et historique',(pace+mean(a))/2]];
    let chosen=null;
    // Au moins deux tirs supplémentaires : ne pas vendre une ligne déjà franchie.
    for(let n=current+1;n<=40;n++){
      const line=n+0.5,need=n-current;
      const models=rates.map(([name,rate])=>{const dist=probabilities(rate*remaining);return {name,p:dist?1-dist.slice(0,need+1).reduce((x,y)=>x+y,0):NaN};});
      if(models.every(model=>Number.isFinite(model.p)&&model.p>=0.80))chosen={line,models};
    }
    return chosen?{ready:true,count:a.length,...chosen}:{ready:false,count:a.length,models:[],reason:'no_agreement'};
  }
  const api={goals,shots,shotsLive};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root)root.SPFiveModels=api;
})(typeof window!=='undefined'?window:null);
