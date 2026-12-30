import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'd:/almoo/project/khandanifood';
const USER_GEO = path.join(ROOT, 'user/public/geo');
const ADMIN_GEO = path.join(ROOT, 'admin/public/geo');

function readTable(file) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const tbl = raw.find((x) => x.type === 'table' && Array.isArray(x.data));
  if (!tbl) throw new Error(`No table found in ${file}`);
  return { raw, tbl };
}

function writeTable(file, name, data) {
  const payload = [
    { type: 'header', version: '5.2.0', comment: 'Khandani Foods verified Bangladesh Geo Data' },
    { type: 'database', name: 'khandani_geo' },
    { type: 'table', name, database: 'khandani_geo', data },
  ];
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(payload, null, 2), 'utf8');
}

// Load existing verified divisions, districts, upazilas
const { raw: divRaw, tbl: divTbl } = readTable(path.join(USER_GEO, 'divisions.json'));
const { raw: distRaw, tbl: distTbl } = readTable(path.join(USER_GEO, 'districts.json'));
const { raw: upaRaw, tbl: upaTbl } = readTable(path.join(USER_GEO, 'upazilas.json'));

const divisions = divTbl.data;
const districts = distTbl.data;
const upazilas = upaTbl.data;

const divById = new Map(divisions.map((d) => [d.id, d]));
const distById = new Map(districts.map((d) => [d.id, d]));

// Zone rule per owner spec:
// Inside Dhaka: Dhaka North + Dhaka South City Corporation (and their thanas/areas)
// Dhaka Suburb: Savar, Keraniganj, Dhamrai, Dohar, Nawabganj (Dhaka district upazilas), Gazipur, Narayanganj
// Outside Dhaka: everything else
function getUpazilaZone(dist) {
  const dn = dist.name.trim().toLowerCase();
  if (dn === 'dhaka' || dn === 'gazipur' || dn === 'narayanganj') return 'dhaka_suburb';
  return 'outside_dhaka';
}

// Enrich every upazila with explicit zone + division_id (never orphan, never missing zone)
for (const u of upazilas) {
  const dist = distById.get(u.district_id);
  if (!dist) throw new Error(`Orphan upazila: ${u.id} ${u.name} (district_id=${u.district_id})`);
  if (u.name === 'Keraniganj') u.bn_name = 'কেরানীগঞ্জ';
  u.division_id = dist.division_id;
  u.zone = getUpazilaZone(dist);
}

// All 12 Official City Corporations of Bangladesh (verified against BBS codes & districts.json IDs)
const CITY_CORPORATIONS = [
  {
    id: 'cc-dncc',
    district_id: '47',
    division_id: '6',
    name: 'Dhaka North City Corporation',
    bn_name: 'ঢাকা উত্তর সিটি কর্পোরেশন',
    short_name: 'DNCC',
    bbs_code: 'BD30261',
    lat: '23.8103',
    lon: '90.4125',
    zone: 'inside_dhaka',
  },
  {
    id: 'cc-dscc',
    district_id: '47',
    division_id: '6',
    name: 'Dhaka South City Corporation',
    bn_name: 'ঢাকা দক্ষিণ সিটি কর্পোরেশন',
    short_name: 'DSCC',
    bbs_code: 'BD30262',
    lat: '23.7231',
    lon: '90.4086',
    zone: 'inside_dhaka',
  },
  {
    id: 'cc-gcc',
    district_id: '41',
    division_id: '6',
    name: 'Gazipur City Corporation',
    bn_name: 'গাজীপুর সিটি কর্পোরেশন',
    short_name: 'GCC',
    bbs_code: 'BD30331',
    lat: '23.9999',
    lon: '90.4203',
    zone: 'dhaka_suburb',
  },
  {
    id: 'cc-ncc',
    district_id: '43',
    division_id: '6',
    name: 'Narayanganj City Corporation',
    bn_name: 'নারায়ণগঞ্জ সিটি কর্পোরেশন',
    short_name: 'NCC',
    bbs_code: 'BD30671',
    lat: '23.6238',
    lon: '90.5000',
    zone: 'dhaka_suburb',
  },
  {
    id: 'cc-ccc',
    district_id: '8',
    division_id: '1',
    name: 'Chattogram City Corporation',
    bn_name: 'চট্টগ্রাম সিটি কর্পোরেশন',
    short_name: 'CCC',
    bbs_code: 'BD20151',
    lat: '22.3569',
    lon: '91.7832',
    zone: 'outside_dhaka',
  },
  {
    id: 'cc-kcc',
    district_id: '27',
    division_id: '3',
    name: 'Khulna City Corporation',
    bn_name: 'খুলনা সিটি কর্পোরেশন',
    short_name: 'KCC',
    bbs_code: 'BD40471',
    lat: '22.8456',
    lon: '89.5403',
    zone: 'outside_dhaka',
  },
  {
    id: 'cc-rcc',
    district_id: '15',
    division_id: '2',
    name: 'Rajshahi City Corporation',
    bn_name: 'রাজশাহী সিটি কর্পোরেশন',
    short_name: 'RCC',
    bbs_code: 'BD50811',
    lat: '24.3745',
    lon: '88.6042',
    zone: 'outside_dhaka',
  },
  {
    id: 'cc-scc',
    district_id: '36',
    division_id: '5',
    name: 'Sylhet City Corporation',
    bn_name: 'সিলেট সিটি কর্পোরেশন',
    short_name: 'SCC',
    bbs_code: 'BD60911',
    lat: '24.8949',
    lon: '91.8687',
    zone: 'outside_dhaka',
  },
  {
    id: 'cc-bcc',
    district_id: '33',
    division_id: '4',
    name: 'Barishal City Corporation',
    bn_name: 'বরিশাল সিটি কর্পোরেশন',
    short_name: 'BCC',
    bbs_code: 'BD10061',
    lat: '22.7010',
    lon: '90.3535',
    zone: 'outside_dhaka',
  },
  {
    id: 'cc-rpcc',
    district_id: '59',
    division_id: '7',
    name: 'Rangpur City Corporation',
    bn_name: 'রংপুর সিটি কর্পোরেশন',
    short_name: 'RpCC',
    bbs_code: 'BD55851',
    lat: '25.7439',
    lon: '89.2752',
    zone: 'outside_dhaka',
  },
  {
    id: 'cc-cucc',
    district_id: '1',
    division_id: '1',
    name: 'Cumilla City Corporation',
    bn_name: 'কুমিল্লা সিটি কর্পোরেশন',
    short_name: 'CuCC',
    bbs_code: 'BD20191',
    lat: '23.4607',
    lon: '91.1809',
    zone: 'outside_dhaka',
  },
  {
    id: 'cc-mcc',
    district_id: '62',
    division_id: '8',
    name: 'Mymensingh City Corporation',
    bn_name: 'ময়মনসিংহ সিটি কর্পোরেশন',
    short_name: 'MCC',
    bbs_code: 'BD45611',
    lat: '24.7471',
    lon: '90.4203',
    zone: 'outside_dhaka',
  },
];

// Validate city corporation parents
const ccById = new Map();
for (const cc of CITY_CORPORATIONS) {
  const dist = distById.get(cc.district_id);
  const div = divById.get(cc.division_id);
  if (!dist || !div || dist.division_id !== cc.division_id) {
    throw new Error(`Invalid parent for city corporation ${cc.id}: dist=${cc.district_id}, div=${cc.division_id}`);
  }
  ccById.set(cc.id, cc);
}

// Major searchable areas & thanas mapped to their exact parent City Corporation
const RAW_CITY_AREAS = [
  // Dhaka North City Corporation (inside_dhaka)
  ['cc-dncc', 'Mirpur', 'মিরপুর', '23.8223', '90.3654'],
  ['cc-dncc', 'Pallabi', 'পল্লবী', '23.8255', '90.3600'],
  ['cc-dncc', 'Kafrul', 'কাফরুল', '23.7995', '90.3820'],
  ['cc-dncc', 'Kazipara', 'কাজীপাড়া', '23.7978', '90.3736'],
  ['cc-dncc', 'Shewrapara', 'শেওড়াপাড়া', '23.7916', '90.3752'],
  ['cc-dncc', 'Agargaon', 'আগারগাঁও', '23.7782', '90.3792'],
  ['cc-dncc', 'Sher-e-Bangla Nagar', 'শেরেবাংলা নগর', '23.7700', '90.3740'],
  ['cc-dncc', 'Shah Ali', 'শাহ আলী', '23.8065', '90.3510'],
  ['cc-dncc', 'Darussalam', 'দারুস সালাম', '23.7825', '90.3522'],
  ['cc-dncc', 'Rupnagar', 'রূপনগর', '23.8180', '90.3538'],
  ['cc-dncc', 'Uttara', 'উত্তরা', '23.8759', '90.3795'],
  ['cc-dncc', 'Uttarkhan', 'উত্তরখান', '23.8808', '90.4310'],
  ['cc-dncc', 'Dakshinkhan', 'দক্ষিণখান', '23.8615', '90.4220'],
  ['cc-dncc', 'Turag', 'তুরাগ', '23.8840', '90.3605'],
  ['cc-dncc', 'Airport (Bimanbandar)', 'বিমানবন্দর', '23.8511', '90.4090'],
  ['cc-dncc', 'Khilkhet', 'খিলক্ষেত', '23.8295', '90.4215'],
  ['cc-dncc', 'Nikunja', 'নিকুঞ্জ', '23.8318', '90.4150'],
  ['cc-dncc', 'Vatara', 'ভাটারা', '23.7985', '90.4250'],
  ['cc-dncc', 'Badda', 'বাড্ডা', '23.7806', '90.4267'],
  ['cc-dncc', 'Gulshan', 'গুলশান', '23.7925', '90.4078'],
  ['cc-dncc', 'Banani', 'বনানী', '23.7937', '90.4066'],
  ['cc-dncc', 'Baridhara', 'বারিধারা', '23.8012', '90.4203'],
  ['cc-dncc', 'Bashundhara R/A', 'বসুন্ধরা আবাসিক', '23.8151', '90.4255'],
  ['cc-dncc', 'Mohakhali', 'মহাখালী', '23.7782', '90.4000'],
  ['cc-dncc', 'Tejgaon', 'তেজগাঁও', '23.7600', '90.3910'],
  ['cc-dncc', 'Hatirjheel', 'হাতিরঝিল', '23.7695', '90.4070'],
  ['cc-dncc', 'Rampura', 'রামপুরা', '23.7618', '90.4210'],
  ['cc-dncc', 'Mohammadpur', 'মোহাম্মদপুর', '23.7658', '90.3584'],
  ['cc-dncc', 'Adabor', 'আদাবর', '23.7706', '90.3578'],
  ['cc-dncc', 'Shyamoli', 'শ্যামলী', '23.7735', '90.3652'],
  ['cc-dncc', 'Kalyanpur', 'কল্যাণপুর', '23.7780', '90.3610'],
  ['cc-dncc', 'Gabtoli', 'গাবতলী', '23.7834', '90.3442'],
  ['cc-dncc', 'Cantonment', 'ক্যান্টনমেন্ট', '23.8190', '90.3980'],
  ['cc-dncc', 'Ibrahimpur', 'ইব্রাহিমপুর', '23.7915', '90.3880'],
  ['cc-dncc', 'Bhashantek', 'ভাসানটেক', '23.8165', '90.3890'],
  ['cc-dncc', 'Farmgate', 'ফার্মগেট', '23.7572', '90.3897'],

  // Dhaka South City Corporation (inside_dhaka)
  ['cc-dscc', 'Dhanmondi', 'ধানমন্ডি', '23.7461', '90.3742'],
  ['cc-dscc', 'Kalabagan', 'কলাবাগান', '23.7495', '90.3810'],
  ['cc-dscc', 'Hazaribagh', 'হাজারীবাগ', '23.7332', '90.3672'],
  ['cc-dscc', 'New Market', 'নিউ মার্কেট', '23.7335', '90.3835'],
  ['cc-dscc', 'Azimpur', 'আজিমপুর', '23.7267', '90.3860'],
  ['cc-dscc', 'Elephant Road', 'এলিফ্যান্ট রোড', '23.7396', '90.3875'],
  ['cc-dscc', 'Shahbagh', 'শাহবাগ', '23.7380', '90.3958'],
  ['cc-dscc', 'Ramna', 'রমনা', '23.7420', '90.4025'],
  ['cc-dscc', 'Segunbagicha', 'সেগুনবাগিচা', '23.7355', '90.4060'],
  ['cc-dscc', 'Kakrail', 'কাকরাইল', '23.7382', '90.4085'],
  ['cc-dscc', 'Malibagh', 'মালিবাগ', '23.7485', '90.4135'],
  ['cc-dscc', 'Shantinagar', 'শান্তিনগর', '23.7405', '90.4140'],
  ['cc-dscc', 'Kawran Bazar', 'কারওয়ান বাজার', '23.7510', '90.3935'],
  ['cc-dscc', 'Motijheel', 'মতিঝিল', '23.7330', '90.4172'],
  ['cc-dscc', 'Paltan', 'পল্টন', '23.7338', '90.4120'],
  ['cc-dscc', 'Khilgaon', 'খিলগাঁও', '23.7535', '90.4270'],
  ['cc-dscc', 'Sabujbagh', 'সবুজবাগ', '23.7400', '90.4310'],
  ['cc-dscc', 'Mugda', 'মুগদা', '23.7305', '90.4320'],
  ['cc-dscc', 'Bashabo', 'বাসাবো', '23.7418', '90.4335'],
  ['cc-dscc', 'Jatrabari', 'যাত্রাবাড়ী', '23.7104', '90.4349'],
  ['cc-dscc', 'Demra', 'ডেমরা', '23.7260', '90.4910'],
  ['cc-dscc', 'Kadamtali', 'কদমতলী', '23.6940', '90.4535'],
  ['cc-dscc', 'Shyampur', 'শ্যামপুর', '23.6945', '90.4370'],
  ['cc-dscc', 'Gandaria', 'গেন্ডারিয়া', '23.7025', '90.4240'],
  ['cc-dscc', 'Sutrapur', 'সূত্রাপুর', '23.7070', '90.4180'],
  ['cc-dscc', 'Kotwali (Dhaka)', 'কোতোয়ালী (ঢাকা)', '23.7105', '90.4090'],
  ['cc-dscc', 'Bangshal', 'বংশাল', '23.7175', '90.4060'],
  ['cc-dscc', 'Wari', 'ওয়ারী', '23.7185', '90.4190'],
  ['cc-dscc', 'Chawkbazar (Dhaka)', 'চকবাজার (ঢাকা)', '23.7165', '90.3965'],
  ['cc-dscc', 'Lalbagh (Dhaka)', 'লালবাগ (ঢাকা)', '23.7190', '90.3880'],
  ['cc-dscc', 'Kamrangirchar', 'কামরাঙ্গীরচর', '23.7155', '90.3710'],

  // Gazipur City Corporation (dhaka_suburb)
  ['cc-gcc', 'Tongi', 'টঙ্গী', '23.8979', '90.4023'],
  ['cc-gcc', 'Joydebpur', 'জয়দেবপুর', '23.9999', '90.4203'],
  ['cc-gcc', 'Board Bazar', 'বোর্ড বাজার', '23.9461', '90.3812'],
  ['cc-gcc', 'Konabari', 'কোনাবাড়ী', '23.9995', '90.3125'],
  ['cc-gcc', 'Kashimpur', 'কাশিমপুর', '23.9800', '90.3350'],
  ['cc-gcc', 'Gazipur Chowrasta', 'গাজীপুর চৌরাস্তা', '23.9896', '90.3832'],
  ['cc-gcc', 'Gacha', 'গাছা', '23.9630', '90.3860'],
  ['cc-gcc', 'Pubail', 'পুবাইল', '23.9520', '90.4530'],

  // Narayanganj City Corporation (dhaka_suburb)
  ['cc-ncc', 'Chashara', 'চাষাড়া', '23.6275', '90.4995'],
  ['cc-ncc', 'Fatullah', 'ফতুল্লা', '23.6433', '90.4769'],
  ['cc-ncc', 'Siddhirganj', 'সিদ্ধিরগঞ্জ', '23.6790', '90.5170'],
  ['cc-ncc', 'Kanchpur', 'কাঁচপুর', '23.7045', '90.5150'],
  ['cc-ncc', 'Shibu Market', 'শিবু মার্কেট', '23.6350', '90.4830'],

  // Chattogram City Corporation (outside_dhaka)
  ['cc-ccc', 'Agrabad', 'আগ্রাবাদ', '22.3238', '91.8118'],
  ['cc-ccc', 'Nasirabad', 'নাসিরাবাদ', '22.3690', '91.8215'],
  ['cc-ccc', 'GEC Circle', 'জিইসি মোড়', '22.3590', '91.8210'],
  ['cc-ccc', 'Khulshi', 'খুলশী', '22.3620', '91.8050'],
  ['cc-ccc', 'Halishahar', 'হালিশহর', '22.3375', '91.7795'],
  ['cc-ccc', 'Pahartali', 'পাহাড়তলী', '22.3665', '91.7875'],
  ['cc-ccc', 'Patenga', 'পতেঙ্গা', '22.2385', '91.7975'],
  ['cc-ccc', 'Kotwali (Ctg)', 'কোতোয়ালী (চট্টগ্রাম)', '22.3400', '91.8350'],
  ['cc-ccc', 'Chawkbazar (Ctg)', 'চকবাজার (চট্টগ্রাম)', '22.3585', '91.8385'],
  ['cc-ccc', 'Panchlaish', 'পাঁচলাইশ', '22.3660', '91.8280'],
  ['cc-ccc', 'Bakalia', 'বাকলিয়া', '22.3380', '91.8520'],
  ['cc-ccc', 'Muradpur', 'মুরাদপুর', '22.3680', '91.8310'],
  ['cc-ccc', 'Oxygen Mor', 'অক্সিজেন মোড়', '22.3930', '91.8215'],
  ['cc-ccc', 'Chandgaon', 'চান্দগাঁও', '22.3820', '91.8490'],

  // Khulna City Corporation (outside_dhaka)
  ['cc-kcc', 'Sonadanga', 'সোনাডাঙ্গা', '22.8180', '89.5415'],
  ['cc-kcc', 'Khalishpur', 'খালিশপুর', '22.8490', '89.5425'],
  ['cc-kcc', 'Daulatpur', 'দৌলতপুর', '22.8740', '89.5220'],
  ['cc-kcc', 'Boyra', 'বয়রা', '22.8330', '89.5380'],
  ['cc-kcc', 'Khulna Sadar', 'খুলনা সদর', '22.8130', '89.5665'],
  ['cc-kcc', 'Nirala', 'নিরালা', '22.8015', '89.5510'],

  // Rajshahi City Corporation (outside_dhaka)
  ['cc-rcc', 'Boalia', 'বোয়ালিয়া', '24.3665', '88.6040'],
  ['cc-rcc', 'Rajpara', 'রাজপাড়া', '24.3740', '88.5840'],
  ['cc-rcc', 'Motihar', 'মতিহার', '24.3660', '88.6370'],
  ['cc-rcc', 'Shah Makhdum', 'শাহ মখদুম', '24.4015', '88.6130'],
  ['cc-rcc', 'Shaheb Bazar', 'সাহেব বাজার', '24.3636', '88.6003'],
  ['cc-rcc', 'Talaimari', 'তালাইমারী', '24.3620', '88.6250'],

  // Sylhet City Corporation (outside_dhaka)
  ['cc-scc', 'Zindabazar', 'জিন্দাবাজার', '24.8965', '91.8690'],
  ['cc-scc', 'Amberkhana', 'আম্বরখানা', '24.9045', '91.8695'],
  ['cc-scc', 'Subid Bazar', 'সুবিদ বাজার', '24.9055', '91.8565'],
  ['cc-scc', 'Uposhohor', 'উপশহর', '24.8880', '91.8835'],
  ['cc-scc', 'Tilagor', 'টিলাগড়', '24.8975', '91.9035'],
  ['cc-scc', 'Bondorbazar', 'বন্দরবাজার', '24.8910', '91.8685'],

  // Barishal City Corporation (outside_dhaka)
  ['cc-bcc', 'Nathullabad', 'নথুল্লাবাদ', '22.7190', '90.3510'],
  ['cc-bcc', 'Rupatali', 'রূপাতলী', '22.6815', '90.3530'],
  ['cc-bcc', 'Sadar Road', 'সদর রোড', '22.7025', '90.3715'],
  ['cc-bcc', 'Kashipur', 'কাশিপুর', '22.7320', '90.3440'],

  // Rangpur City Corporation (outside_dhaka)
  ['cc-rpcc', 'Jahaj Company Mor', 'জাহাজ কোম্পানি মোড়', '25.7475', '89.2500'],
  ['cc-rpcc', 'Shapla Chattar', 'শাপলা চত্বর', '25.7415', '89.2610'],
  ['cc-rpcc', 'Lalbagh (Rangpur)', 'লালবাগ (রংপুর)', '25.7160', '89.2545'],
  ['cc-rpcc', 'Modern Mor', 'মডার্ন মোড়', '25.7145', '89.2640'],

  // Cumilla City Corporation (outside_dhaka)
  ['cc-cucc', 'Kandirpar', 'কান্দিরপাড়', '23.4615', '91.1815'],
  ['cc-cucc', 'Tomchom Bridge', 'টমছম ব্রিজ', '23.4500', '91.1865'],
  ['cc-cucc', 'Racecourse', 'রেসকোর্স', '23.4680', '91.1745'],
  ['cc-cucc', 'Shashongachha', 'শাসনগাছা', '23.4730', '91.1690'],

  // Mymensingh City Corporation (outside_dhaka)
  ['cc-mcc', 'Ganginarpar', 'গাঙ্গিনারপাড়', '24.7535', '90.4055'],
  ['cc-mcc', 'Town Hall (Mymensingh)', 'টাউন হল (ময়মনসিংহ)', '24.7565', '90.4035'],
  ['cc-mcc', 'Charpara', 'চরপাড়া', '24.7425', '90.4085'],
  ['cc-mcc', 'Maskanda', 'মাসকান্দা', '24.7310', '90.4045'],
];

const cityAreas = RAW_CITY_AREAS.map(([ccId, name, bn_name, lat, lon], idx) => {
  const cc = ccById.get(ccId);
  if (!cc) throw new Error(`Unknown city corp ${ccId}`);
  return {
    id: `ca-${idx + 1}`,
    city_corp_id: cc.id,
    district_id: cc.district_id,
    division_id: cc.division_id,
    name,
    bn_name,
    lat,
    lon,
    zone: cc.zone,
  };
});

// Write all 5 files to both user/public/geo and admin/public/geo
for (const dir of [USER_GEO, ADMIN_GEO]) {
  writeTable(path.join(dir, 'divisions.json'), 'divisions', divisions);
  writeTable(path.join(dir, 'districts.json'), 'districts', districts);
  writeTable(path.join(dir, 'upazilas.json'), 'upazilas', upazilas);
  writeTable(path.join(dir, 'city_corporations.json'), 'city_corporations', CITY_CORPORATIONS);
  writeTable(path.join(dir, 'city_areas.json'), 'city_areas', cityAreas);
}

// Integrity & Zone Report
const counts = {
  divisions: divisions.length,
  districts: districts.length,
  upazilas: upazilas.length,
  city_corporations: CITY_CORPORATIONS.length,
  city_areas: cityAreas.length,
};

const zoneCounts = { inside_dhaka: 0, dhaka_suburb: 0, outside_dhaka: 0, missing: 0 };
for (const item of [...upazilas, ...CITY_CORPORATIONS]) {
  if (item.zone in zoneCounts) zoneCounts[item.zone]++;
  else zoneCounts.missing++;
}

const dhakaUpas = upazilas.filter((u) => u.district_id === '47').map((u) => `${u.name} (${u.zone})`);
const dhakaCCs = CITY_CORPORATIONS.filter((c) => c.district_id === '47').map((c) => `${c.name} (${c.zone})`);

console.log('=== GEO UPDATE REPORT ===');
console.log('Counts:', JSON.stringify(counts));
console.log('Zone counts (upazilas + city corps):', JSON.stringify(zoneCounts));
console.log('Dhaka district upazilas (5):', dhakaUpas);
console.log('Dhaka city corps (2):', dhakaCCs);
console.log('City areas missing zone:', cityAreas.filter((a) => !a.zone).length);
