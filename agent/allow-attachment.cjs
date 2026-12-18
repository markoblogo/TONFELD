// Owner-operated helper, never registered as an agent tool.
const path=require('node:path');
const {grant}=require('./grants');
const home=path.resolve(__dirname,'../..');
const [origin,basename]=process.argv.slice(2);
if(!origin||!basename)throw Error('Provide the exact site origin and one filename in Input.');
console.log(grant(home,origin,basename));
