export const regions = [
 'NCR','CAR','Ilocos Region','Cagayan Valley','Central Luzon','CALABARZON','MIMAROPA',
 'Bicol Region','Western Visayas','Negros Island Region','Central Visayas','Eastern Visayas',
 'Zamboanga Peninsula','Northern Mindanao','Davao Region','SOCCSKSARGEN','Caraga','BARMM'
]

export { concepts } from '../supabase/functions/uma/concepts.ts'
export function regionSelect(label:string, filter=false) {
 const el=document.createElement('select')
 el.name='region'
 el.setAttribute('aria-label',label)
 el.required=!filter
 el.add(new Option(filter?'All regions':'Select region',''))
 for(const region of regions) el.add(new Option(region,region))
 if(filter) el.add(new Option('Region unspecified','-'))
 return el
}
