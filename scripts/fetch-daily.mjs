// Picks five random active US listings and writes daily/YYYY-MM-DD.json.
// Usage: RENTCAST_API_KEY=... node scripts/fetch-daily.mjs [YYYY-MM-DD]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const CITIES = `Chicago,IL|New York,NY|Los Angeles,CA|San Francisco,CA|San Diego,CA|Sacramento,CA|Seattle,WA|Spokane,WA|Portland,OR|Boise,ID|Denver,CO|Colorado Springs,CO|Salt Lake City,UT|Las Vegas,NV|Phoenix,AZ|Tucson,AZ|Santa Fe,NM|Albuquerque,NM|Austin,TX|Dallas,TX|Houston,TX|San Antonio,TX|Oklahoma City,OK|Tulsa,OK|Wichita,KS|Kansas City,MO|Saint Louis,MO|Omaha,NE|Des Moines,IA|Minneapolis,MN|Duluth,MN|Fargo,ND|Milwaukee,WI|Madison,WI|Detroit,MI|Grand Rapids,MI|Indianapolis,IN|Columbus,OH|Cleveland,OH|Cincinnati,OH|Louisville,KY|Nashville,TN|Memphis,TN|Atlanta,GA|Savannah,GA|Birmingham,AL|New Orleans,LA|Little Rock,AR|Miami,FL|Tampa,FL|Orlando,FL|Jacksonville,FL|Charleston,SC|Charlotte,NC|Raleigh,NC|Richmond,VA|Washington,DC|Baltimore,MD|Philadelphia,PA|Pittsburgh,PA|Buffalo,NY|Boston,MA|Providence,RI|Burlington,VT|Portland,ME`.split('|');
const TYPES = { 'Single Family': 'House', Condo: 'Condo', Townhouse: 'Townhouse' };
const COUNT = 5, MAX_CALLS = 12;

const key = process.env.RENTCAST_API_KEY;
if (!key) { console.error('Set RENTCAST_API_KEY first.'); process.exit(1); }
const base = process.env.RENTCAST_URL || 'https://api.rentcast.io';
const date = process.argv[2] || new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { console.error('Date must be YYYY-MM-DD.'); process.exit(1); }
const file = new URL(`../daily/${date}.json`, import.meta.url);
// Never swap homes on people who have already played the day.
if (existsSync(file)) { console.log(`${date} already has its homes.`); process.exit(0); }

const pick = a => a.splice(Math.floor(Math.random() * a.length), 1)[0];
const usable = l => l.status === 'Active' && TYPES[l.propertyType] && l.price >= 50000 && l.price <= 10000000 && l.bedrooms > 0 && l.bathrooms > 0 && l.squareFootage > 0 && l.addressLine1;
const toHome = l => ({
  address: [l.addressLine1, l.addressLine2].filter(Boolean).join(', '),
  neighborhood: null, city: `${l.city}, ${l.state}`, type: TYPES[l.propertyType],
  beds: l.bedrooms, baths: l.bathrooms, sqft: l.squareFootage,
  lot: l.lotSize && l.propertyType !== 'Condo' ? (l.lotSize / 43560).toFixed(2) + ' acre' : null,
  year: l.yearBuilt ?? null, hoa: l.hoa?.fee ?? null, price: l.price,
  description: l.daysOnMarket != null ? `On the market for ${l.daysOnMarket} day${l.daysOnMarket === 1 ? '' : 's'}.` : ''
});

const homes = [];
for (let calls = 0; homes.length < COUNT && calls < MAX_CALLS; calls++) {
  const [city, state] = pick(CITIES).split(',');
  const res = await fetch(`${base}/v1/listings/sale?${new URLSearchParams({ city, state, status: 'Active', limit: '100' })}`, { headers: { 'X-Api-Key': key, Accept: 'application/json' } });
  if (res.status === 404) continue; // nothing listed there
  if (!res.ok) { console.error(`Listing service answered ${res.status}: ${(await res.text()).slice(0, 300)}`); process.exit(1); }
  const found = (await res.json()).filter(usable);
  if (found.length) homes.push(toHome(pick(found)));
}
if (homes.length < COUNT) { console.error(`Only found ${homes.length} usable homes, so nothing was written.`); process.exit(1); }
mkdirSync(new URL('.', file), { recursive: true });
writeFileSync(file, JSON.stringify(homes, null, 2) + '\n');
console.log(`Wrote ${COUNT} homes for ${date}.`);
