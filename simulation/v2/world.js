// tests: the world to use. CITY=bhubaneswar for the real city, otherwise the six test cities
module.exports=()=>{const World2=require('./world2.js');if(!process.env.CITY)return World2.build({seed:1,scale:1});const W=require('./realcity.js').build(JSON.parse(require('fs').readFileSync(__dirname+'/cities/'+process.env.CITY+'.json')),World2);require('./streetlife.js').apply(W);return W};
