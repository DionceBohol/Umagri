// One concept per row. Keep unfamiliar words for exact matches, e.g. local place names.
const groups = [
 'rice humay palay bugas','corn maize mais','tomato tomatoes kamatis','banana bananas saging',
 'coconut coconuts lubi niyog','eggplant talong tarong','squash kalabasa','mango mangoes mangga',
 'cassava balanghoy kamotengkahoy','onion onions sibuyas','chili sili','vegetables utanon',
 'goat goats kanding kambing','chicken chickens hen hens manok','pig pigs swine baboy',
 'cow cows cattle baka','duck ducks itik','carabao buffalo kabaw kalabaw','fish isda',
 'leaf leaves dahon dahonan','root roots gamot ugat','stem stems puno','fruit fruits bunga',
 'plant plants tanom tanum','seedling seedlings semilya','flower flowers bulak',
 'yellow yellowing yellowed dilaw dalag dalagdalag nanilaw nilaw nagdalag nagkadalag yellowish nidalag nagyellow',
 'spots spot spotting specks blotches mantsa batik tuldok',
 'wilt wilts wilting wilted laya nalaya malaya nangalaya nalaylay laylay naluyat nalata naluyos',
 'dry dried drying drought uga nauga nangauga hulaw','rot rotting rotten decay dunot nadunot nangadunot',
 'pest pests insect insects peste insekto','worms worm caterpillar caterpillars ulod uod',
 'holes hole buslot lungag','fungus fungal amag','disease diseases sakit','blight', 'blast',
 'appetite eating eat eats kaon mokaon mukaon gana','low less poor decreased gamay kulang',
 'heat hot init kainit','rain rainy ulan','water tubig','flood flooded baha','soil yuta',
 'dead dying died patay namatay nangamatay','weak weakness luya naluya','diarrhea kalibanga nagkalibanga',
 'cough coughing ubo giubo','black itom','white puti','brown kape','red pula'
].map(row=>row.split(' '))
const synonyms = new Map(groups.flatMap(group=>group.map(word=>[word,group] as const)))
const ignore = new Set('my the is are why what on in of to a an and with for how do i can has have there at sa ang ug og mga akong ako nako nga kay ni na man unsa unsay nganong ngano naa may adunay pag ba murag usa dili wala walay'.split(' '))
export function concepts(query:string) {
 const words = query.toLowerCase().match(/[a-z0-9]+/g) || []
 return [...new Set(words.filter(w=>!ignore.has(w)))].map(w=>synonyms.get(w) || [w])
   .filter((group,i,all)=>all.indexOf(group)===i).slice(0,16)
}
