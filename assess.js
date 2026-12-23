/* Brickloop homebuyer assessment: the 32 Bangalore checks, their colours, the Brickloop Score and the Growth outlook,
   and every public view of an approved assessment (property page, Compare, How we assess, The Yes Test).
   Public views read approved findings with the publishable key only, so a signed-in team member sees exactly what a
   visitor sees. Drafts, internal references and buyer details never load here. Scores are computed in the database
   when an approver publishes; the same rules are mirrored below only for the team's draft preview and the examples. */
(() => {
  const U = window.BLUI;
  if (!U) return;
  const { esc, $, $$, L, byId } = U;
  const C = window.BL_CONFIG || {};
  // config.js can hide either number everywhere and keep the colours: hideScore: true, hideGrowth: true
  const SHOW_SCORE = () => C.hideScore !== true, SHOW_GROWTH = () => C.hideGrowth !== true;

  /* ================= The 32 checks ================= */
  const AREAS = [
    [1, 'Land and title'], [2, 'Approvals and building'], [3, 'Water, drains and environment'], [4, 'Developer record'],
    [5, 'Price and terms'], [6, 'Location and daily life'], [7, 'Growth and rental potential'],
  ];
  // n, a (area), t (title), s (short name), w (what we check), ap/vi/pl (applies to apartment, villa, plot: yes, no, rarely,
  // ready = ready homes only, building = under construction only), pn (plot wording), gate, g/y/r (what each colour means),
  // ask and when (the buyer's own question in The Yes Test). Kept in step with public.assessment_checks.
  const CHECKS = [
    {"n": 1, "a": 1, "t": "Khata and e-Khata", "s": "Khata", "w": "A-khata or B-khata, and whether an e-Khata is issued for this property or each flat", "ap": "yes", "vi": "yes", "pl": "yes", "gate": true, "g": "A-khata with e-Khata issued", "y": "A-khata, e-Khata applied for and not yet issued", "r": "B-khata on a multi-unit building, or no khata", "ask": "Is the land A-khata, and has an e-Khata been issued for this home?", "when": "pay"},
    {"n": 2, "a": 1, "t": "Title chain and encumbrance", "s": "Title chain", "w": "RTC and mutation records, 30-year EC from Kaveri, PTCL restrictions, and a qualified lawyer’s written opinion", "ap": "yes", "vi": "yes", "pl": "yes", "gate": true, "g": "Clean 30-year EC, mutation matches, lawyer’s opinion clear", "y": "Lawyer’s opinion pending, or a loan charge the developer will close at registration", "r": "Break in the chain, a live suit, or PTCL restriction", "ask": "Has a lawyer who works for you read the title documents and the 30-year EC?", "when": "pay"},
    {"n": 3, "a": 1, "t": "Land conversion and zoning", "s": "Conversion and zoning", "w": "Conversion order for the whole parcel, and the land use allowed under the Revised Master Plan 2015", "ap": "yes", "vi": "yes", "pl": "yes", "gate": true, "g": "Conversion order for the whole parcel, residential use allowed", "y": "Conversion covers the parcel but an order is awaited for a small part", "r": "No conversion, or the zone does not allow housing", "ask": "Has the whole parcel been converted for housing, and does the zoning allow it?", "when": "pay"},
    {"n": 4, "a": 1, "t": "Acquisition and road widening", "s": "Acquisition", "w": "Any BDA, KIADB or road-widening notice on the land", "ap": "yes", "vi": "yes", "pl": "yes", "gate": true, "g": "No notice found in BDA, KIADB or road records", "y": "A widening line touches the boundary but not the buildings or plots", "r": "An acquisition notice covers the land", "ask": "Have you checked for any acquisition or road-widening notice on this land?", "when": "pay"},
    {"n": 5, "a": 1, "t": "Ownership structure", "s": "Ownership structure", "w": "Landowner and developer shares under a joint development, the buyer’s undivided share, and the deed of declaration", "ap": "yes", "vi": "yes", "pl": "rarely", "pn": "JD layouts only", "g": "Developer’s share confirmed for this home, undivided share stated", "y": "Undivided share missing from the draft agreement", "r": "Home sits in the landowner’s share but is sold by the developer without the landowner’s consent", "ask": "If this is a joint development, do you know whose share your home falls in?", "when": "pay"},
    {"n": 6, "a": 2, "t": "Promoter, phase and K-RERA", "s": "Promoter, phase, K-RERA", "w": "The promoter and selling entity match the papers, and the K-RERA number, phase and completion date", "ap": "yes", "vi": "yes", "pl": "yes", "gate": true, "g": "Names and phase match the K-RERA entry", "y": "Completion date on K-RERA later than the sales date", "r": "Seller is not the registered promoter, or a required registration is missing", "ask": "Do the seller, the promoter and the K-RERA phase all match your papers?", "when": "visit"},
    {"n": 7, "a": 2, "t": "Plan approval and jurisdiction", "s": "Plan approval", "w": "Which body approves here (GBA corporation, BDA, BMRDA, BIAAPA or panchayat), the approved plan for this tower or plot, and the commencement certificate", "ap": "yes", "vi": "yes", "pl": "yes", "pn": "Layout approval", "gate": true, "g": "Approved plan matches the tower or plot, commencement certificate issued", "y": "Plan revision applied for and pending", "r": "Floors or units beyond the approved plan", "ask": "Is there an approved plan, from the right authority, for your exact tower or plot?", "when": "pay"},
    {"n": 8, "a": 2, "t": "Height, fire and airport clearances", "s": "Clearances", "w": "Fire clearance for buildings 21 m and taller, and airport height clearance where the site is in an airport zone", "ap": "yes", "vi": "rarely", "pl": "no", "g": "Fire and airport clearances in hand where needed", "y": "Clearance applied for on a building still below the height that needs it", "r": "Building above 21 m with no fire clearance, or above the airport height limit", "ask": "If the building is 21 m or taller, or near an airport, are the clearances in place?", "when": "pay"},
    {"n": 9, "a": 2, "t": "Occupancy certificate scope", "s": "OC scope", "w": "Exactly which towers or buildings the full or partial OC covers", "ap": "ready", "vi": "ready", "pl": "no", "gate": true, "g": "OC names this tower", "y": "Partial OC that excludes common areas still being built", "r": "Ready home sold with no OC for its tower", "ask": "For a ready home, does the occupancy certificate name your building?", "when": "pay"},
    {"n": 10, "a": 2, "t": "Home loan approvals", "s": "Home loans", "w": "Which banks have approved loans for this project", "ap": "yes", "vi": "yes", "pl": "yes", "g": "Two or more major banks approved", "y": "One bank only", "r": "No bank will lend on it", "ask": "Have at least two major banks approved loans for this project?", "when": "negotiate"},
    {"n": 11, "a": 3, "t": "Lake buffers", "s": "Lake buffers", "w": "Distance to the nearest lake against the 2026 buffer for that lake’s size, and against the older 30 m line", "ap": "yes", "vi": "yes", "pl": "yes", "gate": true, "g": "Outside the 2026 buffer and the older 30 m line", "y": "Outside the 2026 buffer but inside the old 30 m line", "r": "Inside the current lake buffer", "ask": "Is the site outside the nearest lake’s buffer, and outside the older 30 m line?", "when": "visit"},
    {"n": 12, "a": 3, "t": "Stormwater drains", "s": "Stormwater drains", "w": "Any rajakaluve (stormwater drain) on or beside the site: distance against the 2025 buffers, any drain covered, narrowed or diverted on the land, and whether it overflows nearby", "ap": "yes", "vi": "yes", "pl": "yes", "gate": true, "g": "No drain on or beside the site, or outside the 2025 buffer with the drain flowing clear", "y": "Outside the buffer, but the drain alongside overflows in heavy rain or a culvert on the approach chokes", "r": "Building or plot inside the current drain buffer, or a drain covered, narrowed or diverted on the land", "ask": "Is the site clear of any stormwater drain buffer, with no drain covered or diverted on the land?", "when": "visit"},
    {"n": 13, "a": 3, "t": "Flood history", "s": "Flood history", "w": "Whether the site, its basement or its approach road flooded in recent monsoons, from residents, news reports and civic flood lists", "ap": "yes", "vi": "yes", "pl": "yes", "g": "No flooding found at the site or approach", "y": "Approach road floods for a few hours in heavy rain", "r": "The site or basement flooded", "ask": "Did the site, its basement and the approach road stay dry in recent monsoons?", "when": "visit"},
    {"n": 14, "a": 3, "t": "Water source", "s": "Water source", "w": "Cauvery connection from the water board, or reliance on borewells and tankers, including in summer", "ap": "yes", "vi": "yes", "pl": "yes", "g": "Cauvery connection in place or sanctioned", "y": "Borewell with a tanker backup plan for summer", "r": "Tankers only, with no source sanctioned", "ask": "Is there a Cauvery connection, or a clear water plan for summer?", "when": "visit"},
    {"n": 15, "a": 3, "t": "Sewage and power", "s": "Sewage and power", "w": "A sewage treatment plant approved and running, the BESCOM connection, and promised backup", "ap": "yes", "vi": "yes", "pl": "yes", "pn": "Layout lines only", "g": "STP running, BESCOM connection in place", "y": "STP or connection applied for, on track for handover", "r": "No STP where one is required", "ask": "Is the sewage plant approved and running, and is power connected?", "when": "visit"},
    {"n": 16, "a": 4, "t": "Delivery record", "s": "Delivery record", "w": "Promised and actual handover dates on two comparable completed projects", "ap": "yes", "vi": "yes", "pl": "yes", "g": "Two comparable projects handed over on time or close to it", "y": "One delay of over a year, explained", "r": "Repeated long delays or stalled projects", "ask": "Have you seen a finished project by this developer, and was it on time?", "when": "visit"},
    {"n": 17, "a": 4, "t": "Progress and possession", "s": "Progress", "w": "Stage on site against the K-RERA completion date", "ap": "building", "vi": "building", "pl": "building", "pn": "Layout works", "g": "Site stage matches the K-RERA date", "y": "Behind by a few months", "r": "Work stopped or far behind with no revised date", "ask": "Does what you saw on site match the K-RERA completion date?", "when": "visit"},
    {"n": 18, "a": 4, "t": "Disputes and finances", "s": "Disputes and finances", "w": "K-RERA complaints and orders, eCourts cases, and NCLT insolvency cases against the promoter", "ap": "yes", "vi": "yes", "pl": "yes", "g": "No material complaints or cases", "y": "A few K-RERA complaints, being resolved", "r": "An NCLT insolvency case or a stay on this project", "ask": "Have you looked for complaints, court cases or insolvency cases against the promoter?", "when": "pay"},
    {"n": 19, "a": 5, "t": "All-in cost and guidance value", "s": "All-in cost", "w": "Dated quote, every mandatory charge, stamp duty and registration on the higher of price or guidance value, and handover charges", "ap": "yes", "vi": "yes", "pl": "yes", "g": "Every mandatory charge priced in a dated quote", "y": "A mandatory charge listed without an amount", "r": "Charges in the agreement that the quote left out", "ask": "Do you have a dated quote that prices every mandatory charge?", "when": "negotiate"},
    {"n": 20, "a": 5, "t": "Area and parking", "s": "Area and parking", "w": "Carpet area against super built-up area, and the parking allotted", "ap": "yes", "vi": "yes", "pl": "yes", "pn": "Plot area only", "g": "Carpet area stated, loading in the usual range, covered parking allotted", "y": "High loading, or open parking only", "r": "Carpet area not disclosed", "ask": "Do you know the carpet area and the parking you get in writing?", "when": "negotiate"},
    {"n": 21, "a": 5, "t": "Comparable value", "s": "Comparable value", "w": "Two or three nearby homes on the same area basis and stage", "ap": "yes", "vi": "yes", "pl": "yes", "g": "Price in line with two or three good comparables", "y": "Above comparables with a reason (finish, location)", "r": "Well above comparables with no reason", "ask": "Have you compared the price with two or three similar homes nearby?", "when": "negotiate"},
    {"n": 22, "a": 5, "t": "EOI, booking and withdrawal terms", "s": "EOI and booking terms", "w": "Who is paid, how much, refund and cancellation terms, and any gap with what sales said", "ap": "yes", "vi": "yes", "pl": "yes", "g": "Written refund terms, payment to the developer’s account", "y": "Refund terms only stated by sales", "r": "Payment asked to a person or an account not the developer’s", "ask": "Do you know who you are paying, and what you get back if you withdraw?", "when": "pay"},
    {"n": 23, "a": 6, "t": "Access and commute today", "s": "Access and commute today", "w": "Approach road and a rush-hour trip to the main job hubs, as it is now, with no future road or metro counted", "ap": "yes", "vi": "yes", "pl": "yes", "g": "Good approach, reasonable rush-hour trip observed", "y": "Long or congested trip to the main job hubs today", "r": "Access only through a disputed or private road", "ask": "Have you made the trip to work at rush hour, both ways?", "when": "visit"},
    {"n": 24, "a": 6, "t": "Daily living conditions", "s": "Daily living", "w": "Noise, neighbouring land use, nearby construction and essentials, by tower or side", "ap": "yes", "vi": "yes", "pl": "yes", "g": "Nothing material observed", "y": "Construction next door for a year or two", "r": "Permanent nuisance such as a landfill or quarry", "ask": "Have you been there in the evening, on the side your home faces?", "when": "visit"},
    {"n": 25, "a": 6, "t": "Schools, hospitals and shops", "s": "Schools, hospitals and shops", "w": "Distance to schools, a multi-speciality hospital, groceries and daily needs, and whether any promised inside the project exist yet", "ap": "yes", "vi": "yes", "pl": "yes", "g": "All within about 5 km", "y": "One of them further away, or promised inside the project and not yet built", "r": "The brochure claims schools or a hospital nearby that do not exist", "ask": "Are schools, a hospital and daily shops close by today?", "when": "visit"},
    {"n": 26, "a": 7, "t": "Metro and suburban rail", "s": "Metro and suburban rail", "w": "Nearest station on operating lines and on lines being built, sanctioned or proposed, with walking or driving distance and each line’s status from BMRCL or K-RIDE", "ap": "yes", "vi": "yes", "pl": "yes", "g": "Station within about 1 km on a line that is operating, or being built with money set aside and an official date", "y": "Station 1 to 3 km away, or within 1 km on a line that is sanctioned but not started. No line nearby and none claimed is also Yellow", "r": "The price or brochure relies on a line that is only proposed or announced, or states a status the official source contradicts", "ask": "Is the nearest metro or rail line one that is running or being built, not only proposed?", "when": "visit"},
    {"n": 27, "a": 7, "t": "Roads and other projects coming", "s": "Roads and projects coming", "w": "Ring roads (PRR or Bengaluru Business Corridor, STRR), flyovers, widening and other public projects near the site, each with its status, funding and official date", "ap": "yes", "vi": "yes", "pl": "yes", "g": "The roads that serve the site are built, or being built with land and money in place", "y": "The price partly relies on a sanctioned or tendered road still acquiring land", "r": "The price relies on a road with no land acquired or no funding, or the brochure misstates its status", "ask": "Are the roads near the site already built, or being built with land acquired?", "when": "visit"},
    {"n": 28, "a": 7, "t": "Jobs and commercial growth", "s": "Jobs and commercial growth", "w": "Tech parks, SEZs and offices running or being built within commuting distance, land zoned commercial or mixed use nearby, and large employers moving in or out", "ap": "yes", "vi": "yes", "pl": "yes", "g": "An established job hub within about 45 minutes at rush hour, and new offices being built", "y": "Jobs depend mainly on parks or SEZs that are approved but not built", "r": "The price relies on a park with no approval, or a main employer nearby is leaving", "ask": "Is there a running job hub within about 45 minutes at rush hour?", "when": "visit"},
    {"n": 29, "a": 7, "t": "Supply and unsold stock", "s": "Supply and unsold stock", "w": "Homes launched within about 3 km, unsold stock in the corridor and how long it takes to sell, this project’s own unsold units, and phases still to launch", "ap": "yes", "vi": "yes", "pl": "yes", "g": "Corridor stock sells as fast as the city average or faster, and nearby launches are not outpacing sales", "y": "Corridor sells slower than the city average, large launches are coming nearby, or many of this project’s units are unsold a year after launch", "r": "Corridor stock would take more than twice the city average to sell, or unsold stock has risen for four quarters in a row with launches ahead of sales", "ask": "Are homes nearby selling about as fast as new ones are launching?", "when": "negotiate"},
    {"n": 30, "a": 7, "t": "Price history", "s": "Price history", "w": "How resale and new-launch prices in the corridor moved over 3, 5 and 10 years against the city, and the guidance value trend", "ap": "yes", "vi": "yes", "pl": "yes", "g": "Corridor prices beat the city over five years, with steady sales", "y": "Prices moved in line with the city, or less than three years of data", "r": "Resale prices flat or falling over three years, or this launch price well above recent resales nearby", "ask": "Have resale prices here kept pace with the city over five years?", "when": "negotiate"},
    {"n": 31, "a": 7, "t": "Rental demand and yield", "s": "Rental demand and yield", "w": "Rents for similar homes, gross yield on the all-in cost, how fast homes let, and who rents here", "ap": "yes", "vi": "yes", "pl": "no", "g": "Yield at or above the corridor’s usual level, and similar homes let within a month", "y": "Yield below the corridor’s usual level, or homes take one to three months to let", "r": "Few tenants: similar homes sit empty for more than three months", "ask": "Do similar homes nearby let within about a month?", "when": "negotiate"},
    {"n": 32, "a": 7, "t": "Resale liquidity", "s": "Resale liquidity", "w": "How many resales happen in this or similar projects nearby, how long they take, and the gap to new-launch prices", "ap": "yes", "vi": "yes", "pl": "yes", "g": "Regular resales in this or similar projects, close to new-launch prices", "y": "Few resales, or resales well below new-launch prices", "r": "Almost no resale market, or resales unsold for many months", "ask": "Do resales here happen regularly, at prices near new launches?", "when": "negotiate"},
  ];
  const SCORE_MAX = 25; // checks 1 to 25 feed the Brickloop Score; 26 to 32 the Growth outlook
  const isGrowth = n => n > SCORE_MAX;
  const KIND = { apartment: 'apartment', villa: 'villa', rowvilla: 'villa', villament: 'villa', plot: 'plot' };
  const KCOL = { apartment: 'ap', villa: 'vi', plot: 'pl' };
  const APPLIES = { yes: '', rarely: 'Rarely', ready: 'Ready homes', building: 'Under construction', no: '' };
  const what = (c, kind) => kind === 'plot' && c.pn ? `${c.w}. For plots: ${c.pn.charAt(0).toLowerCase() + c.pn.slice(1)}.` : c.w;

  const RATE = { green: 'Green', yellow: 'Yellow', red: 'Red', not_applicable: 'Not applicable', na: 'Not applicable', none: 'Not yet checked' };
  const RATE_SAYS = {
    green: ['Checked, and nothing here stands in the way at this stage.', 'A source document we read, or something we saw on site.'],
    yellow: ['A trade-off to weigh, or a gap a named step can close before paying.', 'Any evidence. A developer’s or seller’s word alone is never better than Yellow.'],
    red: ['A confirmed problem. Pay nothing until it is fixed, and some cannot be fixed.', 'A source document or site observation, plus the action and who owns it.'],
    not_applicable: ['The check does not fit this property, and we write down why.', 'A reason.'],
    none: ['We have not looked yet, so there is no colour. It never counts in a home’s favour.', 'None.'],
  };
  const EV = { source_document: 'Source document checked', observed_on_site: 'Observed on site', stated_by_seller: 'Developer or seller stated', estimated: 'Estimated', market_data: 'Market data', awaiting: 'Awaiting evidence' };
  const EV_SAYS = {
    source_document: 'We read the document itself, at its source where we could.',
    observed_on_site: 'A Brickloop advisor saw it on site, on the date shown.',
    stated_by_seller: 'The developer or seller told us. We say so and do not vouch for it.',
    estimated: 'Our working figure, with the method beside it.',
    market_data: 'Past figures for the corridor from a named source, dated within the last six months. Growth checks only.',
    awaiting: 'Not checked yet. Nothing is filled in until it is.',
  };
  const EV_CHIP = { source_document: 'ver', observed_on_site: 'obs', stated_by_seller: 'own', estimated: 'est', market_data: 'mkt', awaiting: 'pen' };
  // Older finding labels, still used by the private second opinion's buyer checks
  const FD = { acceptable: 'Acceptable for this stage', trade_off: 'Buyer trade-off', requires_resolution: 'Requires resolution', not_applicable: 'Not applicable' };
  const RC = { shortlist_visit: 'Shortlist for a visit', proceed_conditions: 'Proceed subject to stated conditions', negotiate: 'Try to negotiate', hold_before_paying: 'Hold before paying', remove_from_shortlist: 'Remove from this buyer’s shortlist' };
  const RC_SAYS = {
    shortlist_visit: 'Worth seeing in person. We say what to look at.',
    proceed_conditions: 'Go ahead once the stated conditions are met.',
    negotiate: 'The exact charge or term we can ask the developer about, and the evidence behind the ask. Never an expected saving.',
    hold_before_paying: 'Pay nothing yet. We say what would lift the hold.',
    remove_from_shortlist: 'Only ever in a private second opinion, for one buyer.',
  };
  const NEGOTIATE = 'We can ask the developer to lower or waive a charge for you. We can’t promise the outcome, and we never quote an expected discount.';
  const BAND = { strong: 'Strong baseline', workable: 'Workable with conditions', resolve: 'Resolve before paying', hold: 'Hold' };
  const BAND_SAYS = { strong: 'Checked widely, nothing material in the way.', workable: 'Several Yellows to settle in writing before paying.', resolve: 'At least one Red, or many gaps.', hold: 'A Red on a gate check.' };
  const GBAND = { strong: 'Strong signals', mixed: 'Mixed signals', weak: 'Weak signals', warning: 'Warning signs' };
  const GBAND_SAYS = { strong: 'Transport, jobs and demand are in place, and supply is in check.', mixed: 'Some growth drivers are still being built, or rent and resale are thin.', weak: 'Supply, demand or price history works against this corridor today.', warning: 'Several drivers are missing or failing.' };
  const PAST = 'Past growth doesn’t promise future growth.';
  const INFRA_KIND = { metro: 'Metro', suburban_rail: 'Suburban rail', road: 'Road', business_park: 'Job hub', other: 'Public project' };
  const INFRA = { operating: 'Operating', under_construction: 'Under construction', sanctioned: 'Sanctioned or tendered', proposed: 'Proposed', announced: 'Announced' };
  const INFRA_SAYS = {
    operating: ['Open to the public.', 'Green'],
    under_construction: ['Work started, money set aside, and an official target date.', 'Green'],
    sanctioned: ['Approved and funded or out to tender, but work not started or land not yet acquired.', 'Yellow'],
    proposed: ['In a plan or project report, with no money committed.', 'No credit: rated as if it does not exist'],
    announced: ['A statement or a brochure only.', 'No credit, and Red if the price or the brochure relies on it'],
  };
  const SCOPE = { phase: 'Whole phase', tower: 'Tower', building: 'Building', plot: 'Plot', unit: 'Unit' };
  const scopeName = (k, r) => k === 'phase' ? 'Whole phase' : (r || SCOPE[k]);
  const RULES_ON = '2026-12-17';

  const day = d => d ? new Date(d.length === 10 ? d + 'T00:00:00' : d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const inr = n => n >= 1e7 ? '₹' + (n / 1e7).toFixed(2).replace(/\.?0+$/, '') + ' Cr' : n >= 1e5 ? '₹' + (n / 1e5).toFixed(2).replace(/\.?0+$/, '') + ' L' : '₹' + Number(n).toLocaleString('en-IN');
  const num = n => Number(n).toLocaleString('en-IN');
  const pct = n => (n > 0 ? '+' : '') + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 1 }) + '%';
  const sixMonthsBefore = (at = new Date()) => { const d = new Date(at); d.setMonth(d.getMonth() - 6); return d.toISOString().slice(0, 10); };
  const stale = d => !!d && String(d).slice(0, 10) < sixMonthsBefore();

  /* ================= Loading approved assessments ================= */
  // Preview copies set window.BL_ASSESS_FIXTURES and BL_CORRIDOR_FIXTURES; the live site reads the database with the public key.
  const cache = new Map(), ccache = new Map();
  const STORED = ['score', 'band', 'red_count', 'gate_red_count', 'checked_count', 'applicable_count', 'red_checks', 'growth_score', 'growth_band',
    'growth_red_count', 'growth_checked_count', 'growth_applicable_count', 'growth_red_checks', 'growth_data_on', 'scope_scores'];
  const shape = a => {
    const v = (a.assessment_versions || []).find(x => x.state === 'approved');
    if (!v) return null;
    const pos = (x, y) => (x.position || 0) - (y.position || 0);
    return {
      id: a.id, project: a.project_id, phase: a.phase, kind: KIND[a.property_kind] || 'apartment', qa: !!a.is_qa,
      version: v.version_no, versionId: v.id || null, approved: v.approved_at, summary: v.summary || '',
      stored: v.score !== undefined ? Object.fromEntries(STORED.map(k => [k, v[k] ?? null])) : null,
      findings: (v.assessment_findings || []).slice().sort((x, y) => x.check_no - y.check_no || pos(x, y)),
      costs: (v.assessment_costs || []).slice().sort(pos),
      recs: (v.assessment_recommendations || []).slice().sort(pos),
    };
  };
  const SEL = `id,project_id,phase,property_kind,assessment_versions(id,version_no,state,summary,approved_at,${STORED.join(',')},assessment_findings(*),assessment_costs(*),assessment_recommendations(*))`;
  const rest = async q => {
    const res = await fetch(`${C.url}/rest/v1/${q}&apikey=${encodeURIComponent(C.key)}`);
    if (!res.ok) throw new Error(String(res.status));
    return res.json();
  };
  const live = () => C.url && C.key && C.previewOnly !== true;
  async function load(pid) {
    if (cache.has(pid)) return cache.get(pid);
    const p = (async () => {
      if (window.BL_ASSESS_FIXTURES) return (window.BL_ASSESS_FIXTURES[pid] || []).map(shape).filter(Boolean);
      if (!live()) return [];
      // Before the 32-check tables exist the query is refused, and every home simply shows Score pending
      try { return (await rest(`assessments?select=${SEL}&project_id=eq.${encodeURIComponent(pid)}&assessment_versions.state=eq.approved`)).map(shape).filter(Boolean); }
      catch (e) { return []; }
    })();
    cache.set(pid, p);
    return p;
  }
  // The project's corridor: its approved market snapshot, and the metro, roads and job hubs that serve it, with this project's distance.
  async function corridor(pid) {
    if (ccache.has(pid)) return ccache.get(pid);
    const p = (async () => {
      if (window.BL_ASSESS_FIXTURES) return (window.BL_CORRIDOR_FIXTURES || {})[pid] || null;
      if (!live()) return null;
      try {
        const pm = await rest(`project_markets?select=market_area_id,market_areas(id,name,localities,note)&project_id=eq.${encodeURIComponent(pid)}`);
        const area = pm[0] && pm[0].market_areas;
        if (!area) return null;
        const id = encodeURIComponent(area.id);
        const [sn, ia, pi] = await Promise.all([
          rest(`market_snapshots?select=*&market_area_id=eq.${id}&state=eq.approved&limit=1`),
          rest(`infra_areas?select=infra_projects(*)&market_area_id=eq.${id}`),
          rest(`project_infra?select=infra_id,distance_km,note&project_id=eq.${encodeURIComponent(pid)}`),
        ]);
        const infra = ia.map(x => x.infra_projects).filter(Boolean).map(x => { const d = pi.find(y => y.infra_id === x.id) || {}; return { ...x, distance_km: d.distance_km ?? null, here: d.note || null }; });
        return { area, snap: sn[0] || null, infra };
      } catch (e) { return null; }
    })();
    ccache.set(pid, p);
    return p;
  }

  /* ================= Reading one assessment ================= */
  // Scopes a buyer can look at: the whole phase, plus each tower, building, plot or unit with its own finding.
  const scopesOf = a => {
    const seen = new Map();
    [...a.findings, ...a.costs, ...a.recs].filter(r => r.scope_kind && r.scope_kind !== 'phase' && r.scope_ref)
      .forEach(r => { const k = r.scope_kind + ':' + r.scope_ref.trim().toLowerCase(); if (!seen.has(k)) seen.set(k, { kind: r.scope_kind, ref: r.scope_ref.trim() }); });
    return [{ kind: 'phase', ref: '' }, ...seen.values()];
  };
  const same = (r, s) => r.scope_kind === s.kind && (r.scope_ref || '').trim().toLowerCase() === s.ref.toLowerCase();
  // The finding that applies to one check for one scope. A finding for Tower A never stands in for Tower B:
  // if a check has tower findings but none for this tower, this tower shows the gap.
  function resolve(a, n, s) {
    const rows = a.findings.filter(f => f.check_no === n);
    const phase = rows.find(f => f.scope_kind === 'phase') || { check_no: n, scope_kind: 'phase', evidence_status: 'awaiting', rating: null };
    const narrow = rows.filter(f => f.scope_kind !== 'phase');
    if (s.kind === 'phase') return { row: phase, narrow };
    const own = narrow.find(f => same(f, s));
    if (own) return { row: own, narrow: [], phase };
    const peers = narrow.filter(f => f.scope_kind === s.kind);
    if (peers.length) return { gap: true, row: { check_no: n, scope_kind: s.kind, scope_ref: s.ref, evidence_status: 'awaiting', rating: null }, peers, phase };
    return { row: phase, narrow: [], inherited: true };
  }
  // One colour per check for a scope, exactly as private.effective_ratings works it out:
  // the whole phase shows the worst of its rows (Red, then not yet checked, then Yellow); a tower shows its own row or the gap.
  const rowRate = (f, dataOn) => {
    if (!f || !f.rating) return null;
    if (f.evidence_status === 'market_data' && stale(f.snapshot_as_of || dataOn)) return null;
    return f.rating === 'not_applicable' ? 'na' : f.rating;
  };
  function rating(a, n, s, dataOn) {
    const rows = a.findings.filter(f => f.check_no === n);
    if (s.kind === 'phase') {
      const hasNarrow = rows.some(f => f.scope_kind !== 'phase');
      const rs = rows.filter(f => !(f.scope_kind === 'phase' && !f.rating && hasNarrow)).map(f => rowRate(f, dataOn));
      if (!rs.length) return null;
      if (rs.every(r => r === 'na')) return 'na';
      if (rs.includes('red')) return 'red';
      if (rs.includes(null)) return null;
      return rs.includes('yellow') ? 'yellow' : 'green';
    }
    const own = rows.find(f => same(f, s));
    if (own) return rowRate(own, dataOn);
    if (rows.some(f => f.scope_kind === s.kind)) return null;
    return rowRate(rows.find(f => f.scope_kind === 'phase'), dataOn);
  }
  const band = sc => sc == null ? null : sc >= 80 ? 'strong' : sc >= 60 ? 'workable' : sc >= 30 ? 'resolve' : 'hold';
  const gband = sc => sc == null ? null : sc >= 80 ? 'strong' : sc >= 60 ? 'mixed' : sc >= 30 ? 'weak' : 'warning';
  // Mirror of private.version_result: Green 100, Yellow 50, Red or not yet checked 0; gates weigh 2; Not applicable left out.
  // Capped at 49 by any Red and 29 by a gate Red; shown once every gate and 80% of the others are rated.
  function compute(a, s) {
    const dataOn = a.stored && a.stored.growth_data_on;
    let app = 0, rated = 0, gApp = 0, gRated = 0, oApp = 0, oRated = 0, w = 0, p = 0, gateReds = 0, gw = 0, gr = 0, gs = 0;
    const reds = [], greds = [], pts = r => r === 'green' ? 100 : r === 'yellow' ? 50 : 0;
    for (const c of CHECKS) {
      const r = rating(a, c.n, s, dataOn);
      if (r === 'na') continue;
      if (!isGrowth(c.n)) {
        const wt = c.gate ? 2 : 1;
        app++; w += wt; c.gate ? gApp++ : oApp++;
        if (r) { rated++; c.gate ? gRated++ : oRated++; }
        p += wt * pts(r);
        if (r === 'red') { reds.push(c.n); if (c.gate) gateReds++; }
      } else {
        gw++; if (r) gr++; gs += pts(r); if (r === 'red') greds.push(c.n);
      }
    }
    const raw = w ? Math.floor(p / w) : null, cap = gateReds ? 29 : reds.length ? 49 : 100;
    const score = raw != null && gRated === gApp && oRated * 5 >= oApp * 4 ? Math.min(raw, cap) : null;
    const graw = gw ? Math.floor(gs / gw) : null;
    const growth = graw != null && gr >= gw - 1 ? Math.min(graw, greds.length ? 49 : 100) : null;
    return { score, band: band(score), raw, red_count: reds.length, gate_red_count: gateReds, checked: rated, applicable: app, red_checks: reds, gates_left: gApp - gRated,
      growth_score: growth, growth_band: gband(growth), growth_raw: graw, growth_red_count: greds.length, growth_checked: gr, growth_applicable: gw, growth_red_checks: greds, growth_data_on: dataOn || null };
  }
  // The published result for a scope comes from what the database stored at approval; the mirror fills in only what was not stored.
  function result(a, s) {
    const mine = compute(a, s), st = a.stored;
    if (!st || st.applicable_count == null) return mine;
    const from = s.kind === 'phase' ? { score: st.score, band: st.band, red_count: st.red_count, gate_red_count: st.gate_red_count, checked: st.checked_count, applicable: st.applicable_count,
      red_checks: st.red_checks || [], growth_score: st.growth_score, growth_band: st.growth_band, growth_red_count: st.growth_red_count, growth_checked: st.growth_checked_count,
      growth_applicable: st.growth_applicable_count, growth_red_checks: st.growth_red_checks || [], growth_data_on: st.growth_data_on }
      : (st.scope_scores || []).find(x => x.kind === s.kind && String(x.ref || '').toLowerCase() === s.ref.toLowerCase());
    return from ? { ...mine, ...from } : mine;
  }
  const applies = (r, s) => r.scope_kind === 'phase' || s.kind === 'phase' || same(r, s);
  function costsFor(a, s) {
    const rows = a.costs.filter(c => applies(c, s));
    const priced = rows.filter(c => c.amount_inr != null && c.kind !== 'optional');
    const sum = xs => xs.reduce((t, c) => t + Number(c.amount_inr), 0);
    return {
      rows,
      nonRefundable: sum(priced.filter(c => !c.refundable)),
      refundable: sum(priced.filter(c => c.refundable)),
      known: sum(priced),
      unpriced: rows.filter(c => c.amount_inr == null && c.kind !== 'optional'),
      quoted: rows.map(c => c.quoted_on).filter(Boolean).sort().pop(),
    };
  }

  /* ================= Drawing ================= */
  const rk = r => r === 'not_applicable' ? 'na' : (r || 'none');
  const chipRate = r => `<span class="rt rt-${rk(r)}">${esc(RATE[rk(r)])}</span>`;
  const mark = (c, r) => `<i class="mk mk-${rk(r)}" title="${esc(c.n + '. ' + c.s + ': ' + RATE[rk(r)])}"></i>`;
  const chipEv = k => `<span class="chip ${EV_CHIP[k] || 'pen'}">${esc(EV[k] || EV.awaiting)}</span>`;
  const chipFd = k => k ? `<span class="fd fd-${k}">${esc(FD[k])}</span>` : '<span class="fd fd-unset">Not yet assessed</span>';
  const byN = n => CHECKS[n - 1];
  const names = ns => ns.map(n => byN(n).s).join(', ');
  const FACT_NAMES = {
    rera_number: 'K-RERA number', phase_registered: 'Phase registered', stated_completion: 'Stated completion date', source: 'Source', applicability: 'Applicability',
    promoter: 'Promoter', seller: 'Selling entity', projects: 'Completed projects compared', stage_observed: 'Stage observed', possession_stated: 'Possession stated',
    documents: 'Documents reviewed', covers: 'What the documents cover', comparables: 'Comparables', payee: 'Paid to', amount: 'Amount', payment_date: 'When',
    refund: 'Refund conditions', deductions: 'Cancellation deductions', discrepancy: 'Written terms against what sales said', observed: 'Observed', reported: 'Reported',
    seasonal: 'Seasonal', affected: 'Affected', observed_at: 'Time observed', reviewer_scope: 'Review scope', khata: 'Khata', distance: 'Distance', buffer: 'Buffer that applies',
    banks: 'Banks', carpet: 'Carpet area', parking: 'Parking', station: 'Station', status: 'Status', unsold: 'Unsold units', rent: 'Rent', yield: 'Gross yield',
  };
  const facts = f => {
    const e = Object.entries(f.facts || {}).filter(([, x]) => x != null && String(x).trim() !== '');
    return e.length ? `<dl class="afacts">${e.map(([k, x]) => `<div><dt>${esc(FACT_NAMES[k] || k.replace(/_/g, ' '))}</dt><dd>${esc(Array.isArray(x) ? x.join('; ') : x)}</dd></div>`).join('')}</dl>` : '';
  };
  function findingBody(f) {
    if (f.rating === 'not_applicable') return `<p>${esc(f.na_reason || '')}</p>`;
    return `${f.buyer_implication ? `<p class="aimp">${esc(f.buyer_implication)}</p>` : ''}
      ${f.public_evidence ? `<p class="aev"><span>Evidence</span>${esc(f.public_evidence)}${f.checked_on ? ` · checked ${esc(day(f.checked_on))}` : ''}</p>` : ''}
      ${facts(f)}
      ${f.open_action ? `<p class="aact"><span>Open action</span>${esc(f.open_action)}${f.action_owner ? ` <i>Owner: ${esc(f.action_owner)}</i>` : ''}</p>` : ''}`;
  }
  const criteria = (c, r) => ['green', 'yellow', 'red'].includes(r) ? `<p class="acrit"><span>${esc(RATE[r])} here means</span>${esc(c[r[0]])}</p>` : '';
  function costBox(a, s) {
    const k = costsFor(a, s);
    if (!k.rows.length) return '';
    return `<div class="acost">
      <table><thead><tr><th>Item</th><th>Amount</th></tr></thead><tbody>${k.rows.map(c => `<tr><td>${esc(c.label)}${c.refundable ? ' <i>(refundable)</i>' : ''}${c.kind === 'optional' ? ' <i>(optional)</i>' : ''}${c.payable_at ? `<br><small>Payable: ${esc(c.payable_at)}</small>` : ''}${c.scope_kind !== 'phase' ? `<br><small>${esc(scopeName(c.scope_kind, c.scope_ref))} only</small>` : ''}</td><td>${c.amount_inr == null ? '<b class="np">Not priced</b>' : esc(inr(c.amount_inr))}</td></tr>`).join('')}</tbody></table>
      <dl class="atot">
        <div><dt>Known non-refundable cost</dt><dd>${esc(inr(k.nonRefundable))}</dd></div>
        <div><dt>Refundable deposits</dt><dd>${esc(inr(k.refundable))}</dd></div>
        <div><dt>Total known cash required${k.unpriced.length ? ', so far' : ''}</dt><dd>${esc(inr(k.known))}</dd></div>
      </dl>
      ${k.unpriced.length ? `<p class="aunp"><b>Not in the total:</b> ${k.unpriced.map(c => esc(c.label) + (c.payable_at ? ` (${esc(c.payable_at.toLowerCase())})` : '')).join(', ')}. ${k.unpriced.length === 1 ? 'This mandatory charge has' : 'These mandatory charges have'} no amount on the quote, so the full cost is not yet known.</p>` : ''}
      ${k.quoted ? `<p class="fine dk">Quote dated ${esc(day(k.quoted))}. Taxes as the quote shows them. Stamp duty and registration are worked out on the higher of the price and the guidance value.</p>` : ''}
    </div>`;
  }
  function checkRow(a, c, s, open = false) {
    const r = resolve(a, c.n, s), f = r.row, col = rating(a, c.n, s, a.stored && a.stored.growth_data_on);
    const note = r.gap ? `<p class="agap">Checked for ${esc(r.peers.map(p => p.scope_ref).join(', '))} only. Nothing we saw for ${r.peers.length === 1 ? 'it' : 'them'} applies to ${esc(s.ref)}.</p>` : '';
    const narrow = (r.narrow || []).map(n => `<div class="anarrow"><p class="ascope">${esc(scopeName(n.scope_kind, n.scope_ref))}</p><div class="atags">${chipRate(n.rating)}${chipEv(n.evidence_status)}</div>${findingBody(n)}</div>`).join('');
    const marketOld = f.evidence_status === 'market_data' && f.rating && !col;
    return `<details class="acheck" data-check="${c.n}" data-rate="${rk(col)}"${open ? ' open' : ''}>
      <summary><span class="an">${String(c.n).padStart(2, '0')}</span><span class="at">${esc(c.t)}${c.gate ? '<b class="gate">Gate</b>' : ''}</span><span class="atags">${chipRate(col)}${chipEv(r.gap ? 'awaiting' : f.evidence_status)}</span></summary>
      <div class="abody"><p class="aq">${esc(what(c, a.kind))}</p>${note}${criteria(c, col)}
        ${marketOld ? '<p class="agap">The corridor data behind this colour is more than six months old, so it counts as not yet checked until we refresh it.</p>' : ''}
        ${r.gap ? '' : findingBody(f)}${c.n === 19 ? costBox(a, s) : ''}${narrow}</div>
    </details>`;
  }
  function recList(recs, s) {
    const xs = recs.filter(r => applies(r, s));
    if (!xs.length) return '';
    return `<ul class="arecs">${xs.map(r => `<li class="rec-${r.kind}"><p class="rk">${esc(RC[r.kind])}${r.scope_kind !== 'phase' ? ` · ${esc(scopeName(r.scope_kind, r.scope_ref))}` : ''}</p>
      <p class="ra">${esc(r.action)}</p><p class="rr">${esc(r.reason)}</p>
      ${r.conditions ? `<p class="rc"><span>${r.kind === 'hold_before_paying' ? 'What lifts the hold' : r.kind === 'negotiate' ? 'What we can ask about' : 'Conditions'}</span>${esc(r.conditions)}</p>` : ''}
      ${r.evidence ? `<p class="rc"><span>Evidence</span>${esc(r.evidence)}</p>` : ''}
      ${r.changes_if ? `<p class="rc"><span>What would change this</span>${esc(r.changes_if)}</p>` : ''}
      ${r.kind === 'negotiate' ? `<p class="fine dk">${esc(NEGOTIATE)}</p>` : ''}</li>`).join('')}</ul>`;
  }

  // The two numbers, each with what stands behind it. A Red is always named beside the number it caps.
  function scoreCard(res, s, a, opts = {}) {
    const where = `${esc(scopeName(s.kind, s.ref))}${a && a.approved ? ` · reviewed ${esc(day(a.approved))}` : ''}`;
    const reds = res.red_count ? `${res.red_count} ${res.red_count === 1 ? 'Red' : 'Reds'}` : '0 Reds';
    const capped = res.score != null && res.raw > res.score ? `<p class="acap">Capped by ${res.red_count} ${res.red_count === 1 ? 'Red' : 'Reds'}: ${esc(names(res.red_checks))}</p>`
      : res.red_count ? `<p class="acap">Red: ${esc(names(res.red_checks))}</p>` : '';
    const left = res.applicable - res.checked;
    const pend = res.score == null ? `<p class="anum pend">Score pending</p><p class="asub">${res.gates_left ? 'Every gate check must be rated first. ' : ''}${left} of ${res.applicable} checks not yet checked.</p>` : '';
    const main = !SHOW_SCORE() ? `<p class="asub">${reds} · ${res.checked} of ${res.applicable} checked</p>`
      : res.score != null ? `<p class="anum">${res.score}<small>/100</small></p><p class="aband b-${res.band}">${esc(BAND[res.band])}</p><p class="asub">${reds} · ${res.checked} of ${res.applicable} checked · ${where}</p>${capped}`
      : `${pend}${res.red_count ? capped : ''}`;
    const gOld = stale(res.growth_data_on);
    const gpend = gOld ? 'The corridor data is more than six months old. Pending until we refresh it.'
      : `${res.growth_applicable - res.growth_checked} of ${res.growth_applicable} growth checks not yet checked${opts.noCorridor ? ', and this corridor has no approved profile yet' : ''}.`;
    const growth = !SHOW_GROWTH() || opts.scoreOnly ? '' : `<div class="ascore g"><p class="eyebrow dk">Growth outlook</p>
      ${res.growth_score != null && !gOld ? `<p class="anum">${res.growth_score}<small>/100</small></p><p class="aband b-${res.growth_band}">${esc(GBAND[res.growth_band])}</p>
        <p class="asub">${res.growth_red_count ? `${res.growth_red_count} ${res.growth_red_count === 1 ? 'Red' : 'Reds'}` : '0 Reds'} · ${res.growth_checked} of ${res.growth_applicable} checked${res.growth_data_on ? ` · market data ${esc(day(res.growth_data_on))}` : ''}</p>
        ${res.growth_red_count ? `<p class="acap">${res.growth_score < (res.growth_raw ?? 0) ? 'Capped by' : 'Red'}: ${esc(names(res.growth_red_checks))}</p>` : ''}`
        : `<p class="anum pend">Growth outlook pending</p><p class="asub">${gpend}</p>`}
      <p class="fine dk">Never added into the Brickloop Score. ${esc(PAST)}</p></div>`;
    return `<div class="ahead${growth ? '' : ' one'}"><div class="ascore"><p class="eyebrow dk">Brickloop Score</p>${main}</div>${growth}</div>`;
  }
  // Seven rows of marks, one per check; Reds and Yellows listed under them in plain words
  function areaMarks(a, s, kind) {
    const dataOn = a.stored && a.stored.growth_data_on;
    return `<div class="amarks">${AREAS.map(([k, t]) => {
      const cs = CHECKS.filter(c => c.a === k), rs = cs.map(c => [c, rating(a, c.n, s, dataOn)]).filter(([c, r]) => !(r === 'na' && kind === 'plot' && c[KCOL.plot] === 'no'));
      return `<div class="amr"><span class="amt">${esc(t)}</span><span class="amk">${rs.map(([c, r]) => mark(c, r)).join('')}</span></div>`;
    }).join('')}<p class="amkey">${['green', 'yellow', 'red', 'none', 'na'].map(r => `<span><i class="mk mk-${r}"></i>${esc(RATE[r])}</span>`).join('')}</p></div>`;
  }
  function plainList(a, s) {
    const dataOn = a.stored && a.stored.growth_data_on;
    const res = CHECKS.map(c => ({ c, col: rating(a, c.n, s, dataOn), r: resolve(a, c.n, s) }));
    const line = x => `<li><b>${esc(x.c.t)}.</b> ${x.r.gap ? `Not checked for ${esc(s.ref)}.` : esc((x.r.narrow || []).concat(x.r.row).filter(f => f.rating === x.col).map(f => f.buyer_implication).filter(Boolean)[0] || '')}</li>`;
    const core = res.filter(x => !isGrowth(x.c.n)), grow = res.filter(x => isGrowth(x.c.n) && (x.col === 'red' || x.col === 'yellow'));
    const red = core.filter(x => x.col === 'red'), yel = core.filter(x => x.col === 'yellow');
    return `${red.length ? `<div class="akey red"><h3>Red: pay nothing until these are settled</h3><ul>${red.map(line).join('')}</ul></div>` : ''}
      ${yel.length ? `<div class="akey"><h3>Yellow: settle in writing or weigh before paying</h3><ul>${yel.map(line).join('')}</ul></div>` : ''}
      ${grow.length ? `<div class="akey"><h3>Growth signals to weigh</h3><ul>${grow.map(x => line(x).replace('<li>', `<li><span class="rt rt-${x.col}">${esc(RATE[x.col])}</span> `)).join('')}</ul></div>` : ''}`;
  }
  // What a buyer reads first, on a phone: the two numbers, the next step, the colours by area, then the Reds and Yellows.
  function summary(a, s, opts = {}) {
    const res = result(a, s), mine = a.recs.filter(r => applies(r, s)), lead = mine.find(r => r.kind === 'hold_before_paying') || mine[0], first = mine;
    return `<div class="asum">
      ${scoreCard(res, s, a, opts)}
      ${first.length ? `<div class="anext"><p class="eyebrow dk">Recommended next</p>${recList([lead], s)}</div>` : ''}
      ${a.summary ? `<p class="alede">${esc(a.summary)}</p>` : ''}
      ${areaMarks(a, s, a.kind)}
      ${plainList(a, s)}
      ${mine.length > 1 ? `<div class="akey"><h3>Our other recommendations</h3>${recList(mine.filter(r => r !== lead), s)}</div>` : ''}
    </div>`;
  }
  function full(a, s, opts = {}) {
    return `${summary(a, s, opts)}
      <div class="aall"><h3 class="h-s">All 32 checks</h3>
      ${AREAS.map(([k, t]) => `<div class="aarea"><p class="eyebrow dk">${esc(t)}</p>${CHECKS.filter(c => c.a === k).map(c => checkRow(a, c, s)).join('')}</div>`).join('')}</div>`;
  }
  const pending = (name, extra = '') => `<div class="apend"><p class="pendb">Score pending</p>
    <p>Brickloop has not published a reviewed assessment for ${esc(name)} yet, so there is no score and no colour. Nothing on this page has been checked by us until it is.</p>${extra}</div>`;

  /* ---------- The corridor panel: past figures only, each with its source and date ---------- */
  function corridorPanel(cd) {
    if (!cd) return '';
    const { area, snap, infra } = cd;
    const s = snap || {};
    const fig = (k, v, note) => v == null || v === '' ? '' : `<div><dt>${esc(k)}</dt><dd>${v}${note ? `<small>${esc(note)}</small>` : ''}</dd></div>`;
    const level = s.price_level === 'city' ? 'City-wide figure' : 'For this corridor';
    const order = { operating: 0, under_construction: 1, sanctioned: 2, proposed: 3, announced: 4 };
    const xs = (infra || []).slice().sort((x, y) => (order[x.status] - order[y.status]) || ((x.distance_km ?? 99) - (y.distance_km ?? 99)));
    return `<div class="acorr"><p class="eyebrow dk">The corridor</p><h3 class="h-s">${esc(area.name)}</h3>
      ${area.localities && area.localities.length ? `<p class="mute">Covers ${esc(area.localities.join(', '))}</p>` : ''}
      ${snap ? `<dl class="acfig">
        ${fig('Price change, 5 years', s.price_change_5y_pct != null ? esc(pct(s.price_change_5y_pct)) : null, `${level}${s.city_price_change_5y_pct != null ? `; city ${pct(s.city_price_change_5y_pct)}` : ''}`)}
        ${fig('Price change, 3 years', s.price_change_3y_pct != null ? esc(pct(s.price_change_3y_pct)) : null, level)}
        ${fig('Rates', s.rate_low_inr_sqft != null ? `₹${esc(num(s.rate_low_inr_sqft))} to ₹${esc(num(s.rate_high_inr_sqft ?? s.rate_low_inr_sqft))} a sq ft` : null)}
        ${fig('Rent', s.rent_low_inr != null ? `₹${esc(num(s.rent_low_inr))} to ₹${esc(num(s.rent_high_inr ?? s.rent_low_inr))} a month` : null, s.rent_note)}
        ${fig('Unsold homes', s.unsold_units != null ? esc(num(s.unsold_units)) : null)}
        ${fig('Time to sell them', s.months_to_sell != null ? `${esc(num(s.months_to_sell))} months` : null, s.city_months_to_sell != null ? `City: ${num(s.city_months_to_sell)} months` : null)}
        ${fig('Launches, last 12 months', s.launches_12m != null ? esc(num(s.launches_12m)) : null)}
        ${fig('Resales, last 12 months', s.resales_12m != null ? esc(num(s.resales_12m)) : null)}
      </dl>
      ${s.summary ? `<p>${esc(s.summary)}</p>` : ''}
      <p class="fine dk">Figures as of ${esc(day(s.as_of))}${stale(s.as_of) ? ', more than six months old. We are refreshing them' : ''}. Sources: ${(s.sources || []).map(x => `${/^https:\/\//.test(x.url || '') ? `<a class="lk" href="${esc(x.url)}" rel="noopener" target="_blank">${esc(x.name)}</a>` : esc(x.name)}${x.dated ? `, ${esc(day(x.dated))}` : ''}${x.covers ? ` (${esc(x.covers)})` : ''}`).join('; ') || 'none listed'}.</p>`
        : '<p class="pendb">Corridor figures pending</p><p class="mute">No approved market data for this corridor yet.</p>'}
      ${xs.length ? `<h4>Metro, roads and job hubs</h4><ul class="ainfra">${xs.map(x => `<li><span class="ist ist-${x.status}">${esc(INFRA[x.status])}</span>
        <div><b>${esc(x.name)}</b> <span class="mute">${esc(INFRA_KIND[x.kind] || '')}${x.distance_km != null ? ` · ${esc(num(x.distance_km))} km from this project` : ''}</span>
        <p class="mute">${x.target ? `Official target ${esc(x.target)}. ` : ''}Source: ${/^https:\/\//.test(x.source_url || '') ? `<a class="lk" href="${esc(x.source_url)}" rel="noopener" target="_blank">${esc(x.official_source)}</a>` : esc(x.official_source)}, checked ${esc(day(x.last_checked))}.${x.note ? ' ' + esc(x.note) : ''}</p></div></li>`).join('')}</ul>
        <p class="fine dk">Proposed and announced projects earn no credit in the Growth outlook. Target dates are the official ones, and they move.</p>` : ''}
      <p class="apast">${esc(PAST)}</p></div>`;
  }

  /* ================= Property page ================= */
  async function prop(l, box) {
    if (!box) return;
    box.innerHTML = '<p class="mute" role="status">Loading the assessment…</p>';
    const [list, cd] = await Promise.all([load(l.id), corridor(l.id)]);
    if (!box.isConnected) return;
    if (!list.length) { box.innerHTML = pending(l.name, cd ? corridorPanel(cd) : ''); return; }
    let ai = 0, si = 0;
    const draw = () => {
      const a = list[ai], scopes = scopesOf(a), s = scopes[si] || scopes[0];
      box.innerHTML = `${a.qa ? '<p class="qa-flag">QA test case, not a real assessment</p>' : ''}
        ${list.length > 1 ? `<div class="aseg" role="group" aria-label="Phase">${list.map((x, i) => `<button type="button" data-aph="${i}" aria-pressed="${i === ai}">${esc(x.phase)}</button>`).join('')}</div>` : ''}
        ${scopes.length > 1 ? `<div class="aseg" role="group" aria-label="Show colours and score for">${scopes.map((x, i) => `<button type="button" data-asc="${i}" aria-pressed="${i === si}">${esc(scopeName(x.kind, x.ref))}</button>`).join('')}</div>` : ''}
        ${full(a, s, { noCorridor: !cd || !cd.snap })}${corridorPanel(cd)}`;
      $$('[data-aph]', box).forEach(b => b.addEventListener('click', () => { ai = +b.dataset.aph; si = 0; draw(); }));
      $$('[data-asc]', box).forEach(b => b.addEventListener('click', () => { si = +b.dataset.asc; draw(); }));
    };
    draw();
  }

  /* ================= Compare ================= */
  async function compare(ls, box) {
    if (!box || !ls.length) return;
    const [all, cds] = await Promise.all([Promise.all(ls.map(l => load(l.id))), Promise.all(ls.map(l => corridor(l.id)))]);
    if (!box.isConnected) return;
    const as = all.map(x => x[0] || null); // the first phase; the property page shows every phase
    const scope = { kind: 'phase', ref: '' };
    const rs = as.map(a => a && result(a, scope));
    // A home with no published assessment says Score pending once, in the first row, and stays empty below it
    const cell = (i, f) => as[i] ? f(as[i], rs[i], cds[i]) : '';
    const row = (k, f, cls = '') => `<div class="cr ${cls}"><span>${k}</span>${as.map((a, i) => `<div class="cv">${cell(i, f)}</div>`).join('')}</div>`;
    const areaCell = (a, k) => {
      const dataOn = a.stored && a.stored.growth_data_on, xs = CHECKS.filter(c => c.a === k).map(c => [c, rating(a, c.n, scope, dataOn)]);
      const flag = xs.filter(([, r]) => r === 'red' || r === 'yellow');
      return `<span class="amk">${xs.filter(([c, r]) => !(r === 'na' && a.kind === 'plot' && c.pl === 'no')).map(([c, r]) => mark(c, r)).join('')}</span>
        ${flag.length ? `<small>${flag.map(([c, r]) => `${esc(c.s)} (${esc(RATE[r])})`).join(', ')}</small>` : ''}`;
    };
    const snap = cd => cd && cd.snap && !stale(cd.snap.as_of) ? cd.snap : null;
    box.innerHTML = `<div class="cr sub"><span>Brickloop assessment <small>Approved assessments only</small></span>${as.map(a => `<div class="cv">${a ? `<b>${esc(a.phase)}</b><small>Reviewed ${esc(day(a.approved))}${a.qa ? ' · QA test case' : ''}</small>` : '<b class="pend">Score pending</b><small>Not reviewed. Nothing here is checked.</small>'}</div>`).join('')}</div>
      ${row('Brickloop Score', (a, r) => r.score != null && SHOW_SCORE() ? `<b class="cnum">${r.score}</b><span class="aband b-${r.band}">${esc(BAND[r.band])}</span><small>${r.red_count ? `${r.red_count} ${r.red_count === 1 ? 'Red' : 'Reds'}: ${esc(names(r.red_checks))}` : '0 Reds'} · ${r.checked} of ${r.applicable} checked</small>`
        : `<b class="pend">Score pending</b><small>${r.red_count ? `${r.red_count} ${r.red_count === 1 ? 'Red' : 'Reds'} · ` : ''}${r.checked} of ${r.applicable} checked</small>`)}
      ${AREAS.map(([k, t]) => row(t, a => areaCell(a, k))).join('')}
      ${SHOW_GROWTH() ? row('Growth outlook', (a, r) => r.growth_score != null && !stale(r.growth_data_on) ? `<b class="cnum">${r.growth_score}</b><span class="aband b-${r.growth_band}">${esc(GBAND[r.growth_band])}</span><small>${r.growth_red_count ? 'Red: ' + esc(names(r.growth_red_checks)) : '0 Reds'}${r.growth_data_on ? ` · data ${esc(day(r.growth_data_on))}` : ''}</small>` : '<b class="pend">Growth outlook pending</b>') : ''}
      ${row('Time to sell unsold homes', (a, r, cd) => { const s = snap(cd); return s && s.months_to_sell != null ? `<b>${esc(num(s.months_to_sell))} months</b>${s.city_months_to_sell != null ? `<small>City: ${esc(num(s.city_months_to_sell))} months</small>` : ''}` : '<small>No approved corridor data</small>'; })}
      ${row('Price change, 5 years', (a, r, cd) => { const s = snap(cd); return s && s.price_change_5y_pct != null ? `<b>${esc(pct(s.price_change_5y_pct))}</b><small>${s.price_level === 'city' ? 'City-wide figure' : 'Corridor'}${s.city_price_change_5y_pct != null ? `; city ${esc(pct(s.city_price_change_5y_pct))}` : ''}</small>` : '<small>No approved corridor data</small>'; })}
      ${row('Rent', (a, r, cd) => { const s = snap(cd); return s && s.rent_low_inr != null ? `<b>₹${esc(num(s.rent_low_inr))} to ₹${esc(num(s.rent_high_inr ?? s.rent_low_inr))}</b><small>${esc(s.rent_note || 'a month')}</small>` : '<small>No approved corridor data</small>'; })}
      ${row('Known cash required', a => { const c = costsFor(a, scope); return c.rows.length ? `<b>${esc(inr(c.known))}</b>${c.unpriced.length ? `<small>Excludes ${c.unpriced.length} unpriced mandatory ${c.unpriced.length === 1 ? 'charge' : 'charges'}</small>` : ''}` : '<small>No dated quote yet</small>'; })}
      ${row('Recommended next', a => a.recs.length ? a.recs.map(r => `<span class="rk">${esc(RC[r.kind])}${r.scope_kind !== 'phase' ? ' · ' + esc(r.scope_ref) : ''}</span>`).join('') : '<small>None yet</small>')}
      <p class="fine dk cpast">Corridor figures are past figures with their own dates. ${esc(PAST)}</p>`;
  }

  /* ================= How we assess ================= */
  // Two labelled worked examples, built from invented figures. Neither is a real home.
  const ex = (n, rating, extra = {}) => ({ check_no: n, scope_kind: 'phase', rating, evidence_status: rating ? 'source_document' : 'awaiting', ...extra });
  const exampleFindings = over => CHECKS.filter(c => !isGrowth(c.n)).map(c => over[c.n] !== undefined ? over[c.n] : ex(c.n, 'green'));
  const EX_COST = {
    id: 'ex-cost', phase: 'Phase 1', kind: 'apartment', approved: '2026-12-15', summary: '', stored: null,
    findings: exampleFindings({
      9: ex(9, 'not_applicable', { na_reason: 'Checked once the homes are complete.' }),
      14: ex(14, 'yellow'), 16: ex(16, 'yellow'), 21: ex(21, 'yellow'), 24: ex(24, 'yellow'), 5: ex(5, null), 8: ex(8, null),
      19: ex(19, 'yellow', { buyer_implication: 'The quoted total leaves out a mandatory charge of unknown value.', public_evidence: 'Developer’s dated cost sheet', checked_on: '2026-12-15',
        open_action: 'Get a revised written quote that prices the clubhouse charge before paying a booking amount.', action_owner: 'Brickloop advisor' }),
    }),
    costs: [
      { label: 'Base price, 2 BHK', kind: 'base_price', amount_inr: 9500000, refundable: false, quoted_on: '2026-12-12', scope_kind: 'phase' },
      { label: 'GST as quoted', kind: 'tax', amount_inr: 475000, refundable: false, scope_kind: 'phase' },
      { label: 'Covered car park', kind: 'parking', amount_inr: 350000, refundable: false, scope_kind: 'phase' },
      { label: 'Maintenance deposit', kind: 'refundable_deposit', amount_inr: 120000, refundable: true, scope_kind: 'phase' },
      { label: 'Clubhouse charge', kind: 'mandatory_charge', amount_inr: null, refundable: false, payable_at: 'At possession', scope_kind: 'phase' },
    ],
    recs: [{ kind: 'negotiate', scope_kind: 'phase', action: 'Ask the developer to price the clubhouse charge in writing, or waive it.', reason: 'A mandatory charge with no amount leaves the full cost unknown.',
      conditions: 'The clubhouse charge, payable at possession.', evidence: 'The dated cost sheet lists the charge with no figure.', changes_if: 'A written amount within the buyer’s budget.' }],
  };
  const EX_KHATA = {
    id: 'ex-khata', phase: 'Layout', kind: 'plot', approved: '2026-12-15', summary: '', stored: null,
    findings: exampleFindings({
      1: ex(1, 'red', { buyer_implication: 'The plot is B-khata, so the sale and any loan are at risk until it is converted.', public_evidence: 'Khata extract from the GBA', checked_on: '2026-12-15',
        open_action: 'Get the A-khata conversion in writing before paying anything.', action_owner: 'Brickloop advisor' }),
      8: ex(8, 'not_applicable', { na_reason: 'A plot has no building to clear for height or fire.' }),
      9: ex(9, 'not_applicable', { na_reason: 'A plot has no occupancy certificate.' }),
      14: ex(14, 'yellow'), 16: ex(16, 'yellow'), 21: ex(21, 'yellow'), 24: ex(24, 'yellow'), 5: ex(5, null), 13: ex(13, null),
    }),
    costs: [], recs: [{ kind: 'hold_before_paying', scope_kind: 'phase', action: 'Pay nothing yet.', reason: 'B-khata on a gate check.', conditions: 'A-khata conversion in writing.', changes_if: 'The conversion order arriving.' }],
  };
  const typeTags = c => `${['ap', 'vi', 'pl'].map((k, i) => c[k] === 'no' ? '' : `<span class="tt">${['Apartment', 'Villa', 'Plot'][i]}${APPLIES[c[k]] ? ` (${esc(APPLIES[c[k]].toLowerCase())})` : ''}</span>`).join('')}${c.gate ? '<span class="tt gate">Gate</span>' : ''}`;
  function how(v) {
    const { hero, cta } = window.BLPages.parts;
    const s = { kind: 'phase', ref: '' };
    const ex1 = result(EX_COST, s), ex2 = result(EX_KHATA, s);
    v.innerHTML = hero('How we assess', 'Thirty-two checks, <em>built for Bangalore.</em>', 'Every assessment covers one project phase, rates each check Green, Yellow or Red, and shows a Brickloop Score that can never hide a Red.', '', 'review') + `
    <section class="sec"><div class="wrap">
      <div class="hwa-intro">
        <p class="eyebrow dk">Why Bangalore needs its own checks</p>
        <ul class="hwa-why">
          <li>The Greater Bengaluru Authority replaced the BBMP in September 2025, with five city corporations. Which body approves a plan now depends on where the land sits.</li>
          <li>An e-Khata is now needed for each flat before it is transferred, and for plan approvals. A-khata or B-khata decides whether a home can be sold and lent on cleanly.</li>
          <li>Lake buffers changed in 2026 and stormwater drain buffers in 2025. A High Court case on both is open, so we also show where a site sits inside the older lines.</li>
        </ul>
        <p>We assess a project one phase at a time. Where a tower, building, plot or unit differs, it gets its own colour. A document checked for Tower A is never evidence for Tower B. <a class="lk" href="#/about">Who does the work</a></p>
      </div>
      <h2 class="h-l rv">Seven areas, <em>thirty-two checks.</em></h2>
      <p class="lede hwa-lede">Gate checks are the ones that can stop a purchase on their own. Each check says whether it applies to apartments, villas or plots.</p>
      <div class="hwa-grid">${AREAS.map(([k, t], i) => `<div class="hwa-area rv d${i % 4}"><p class="eyebrow dk">${esc(t)}</p><ol>${CHECKS.filter(c => c.a === k).map(c => `<li><span>${String(c.n).padStart(2, '0')}</span><div><h3>${esc(c.t)}</h3><p>${esc(c.w)}.</p><p class="tts">${typeTags(c)}</p></div></li>`).join('')}</ol></div>`).join('')}</div>
    </div></section>
    <section class="sec ivory"><div class="wrap">
      <h2 class="h-l rv">One colour <em>per check.</em></h2>
      <p class="lede hwa-lede">The colour says what a buyer should do, not how much we like the project.</p>
      <div class="hwa-rates">${['green', 'yellow', 'red', 'not_applicable', 'none'].map(r => `<div>${chipRate(r)}<p>${esc(RATE_SAYS[r][0])}</p><p class="mute"><b>Evidence needed:</b> ${esc(RATE_SAYS[r][1])}</p></div>`).join('')}</div>
      <p class="fine dk">Five rules sit in the database, not only on this page: awaiting evidence never carries a colour; a developer’s or seller’s word is never Green; title is Green only with a qualified lawyer’s written opinion on record; a Red always names the action and who owns it; and market data older than six months counts as not yet checked.</p>
    </div></section>
    <section class="sec"><div class="wrap">
      <p class="eyebrow dk">Brickloop Score</p>
      <h2 class="h-l rv">One number, <em>and it can’t hide a Red.</em></h2>
      <div class="hwa-two">
        <div class="hwa-how"><h3 class="h-s">How it is worked out</h3><ul>
          <li>Checks 1 to 25 count. Green scores 100, Yellow 50, and Red or not yet checked 0, so a gap can only pull the score down.</li>
          <li>Gate checks count double. Not applicable is left out.</li>
          <li>Any Red caps the score at 49. A Red on a gate check caps it at 29.</li>
          <li>It shows only once every gate check and at least 80% of the others are rated. Until then the page says Score pending.</li>
          <li>It is always shown with the number of Reds, how many checks were rated, the tower or phase it covers and the review date.</li>
          <li>The database works it out when an approver publishes. Nobody can type a score in, and a buyer’s budget or commute never changes it.</li></ul></div>
        <div><h3 class="h-s">What the bands mean</h3><ul class="hwa-bands">${['strong', 'workable', 'resolve', 'hold'].map((b, i) => `<li><span class="aband b-${b}">${esc(BAND[b])}</span><b>${['80 to 100', '60 to 79', '30 to 59', '0 to 29'][i]}</b><p>${esc(BAND_SAYS[b])}</p></li>`).join('')}</ul></div>
      </div>
    </div></section>
    <section class="sec ivory"><div class="wrap">
      <p class="eyebrow dk">Growth outlook</p>
      <h2 class="h-l rv">The corridor, <em>scored on its own.</em></h2>
      <p class="lede hwa-lede">Checks 26 to 32 rate the corridor and its market: metro and rail, roads, jobs, supply, price history, rent and resale. They get their own number beside the Brickloop Score and are never added into it, so a hot market can never lift a project with a title problem.</p>
      <div class="hwa-two">
        <div class="hwa-how"><h3 class="h-s">How it is worked out</h3><ul>
          <li>The same points as the score, with the seven checks weighing the same. Rent is left out for plots.</li>
          <li>Any Red caps it at 49. Oversupply is the Red we expect most often: when a corridor’s unsold homes would take more than twice the city average to sell, prices and rents struggle for years.</li>
          <li>It shows once all but one of the growth checks are rated, on corridor data no more than six months old.</li>
          <li>Every figure is a past figure with its source and date. We make no forecast and quote no expected return.</li></ul>
          <ul class="hwa-bands">${['strong', 'mixed', 'weak', 'warning'].map((b, i) => `<li><span class="aband b-${b}">${esc(GBAND[b])}</span><b>${['80 to 100', '60 to 79', '30 to 59', '0 to 29'][i]}</b><p>${esc(GBAND_SAYS[b])}</p></li>`).join('')}</ul></div>
        <div><h3 class="h-s">A metro line counts for what has happened to it</h3><ul class="hwa-ladder">${Object.keys(INFRA).map(k => `<li><span class="ist ist-${k}">${esc(INFRA[k])}</span><p>${esc(INFRA_SAYS[k][0])}</p><p class="mute">Most it can earn: ${esc(INFRA_SAYS[k][1])}</p></li>`).join('')}</ul>
          <p class="fine dk">Each item shows its official source (BMRCL, K-RIDE, BDA, NHAI or the GBA) and the date we last checked it. Market figures come from public indices and reports such as NHB RESIDEX and broker research; most are city-wide, and we say so wherever a figure is not for the corridor itself.</p></div>
      </div>
      <p class="apast">${esc(PAST)}</p>
    </div></section>
    <section class="sec"><div class="wrap">
      <h2 class="h-l rv">How we know, <em>on every finding.</em></h2>
      <ul class="hwa-l hwa-ev">${Object.keys(EV).map(k => `<li>${chipEv(k)}<p>${esc(EV_SAYS[k])}</p></li>`).join('')}</ul>
      <p class="fine dk">Each finding also says, in one sentence, what it means for a buyer, and any open action with who owns it.</p>
      <h2 class="h-l rv hwa-gap">Recommendations are <em>actions.</em></h2>
      <p class="lede hwa-lede">People write and approve every recommendation. Each one gives the action, the reason, and what would change it.</p>
      <ul class="hwa-recs">${Object.keys(RC).map(k => `<li><b>${esc(RC[k])}</b><p>${esc(RC_SAYS[k])}</p></li>`).join('')}</ul>
      <p class="hwa-neg">${esc(NEGOTIATE)}</p>
    </div></section>
    <section class="sec ivory"><div class="wrap">
      <p class="eyebrow dk">Worked examples</p>
      <h2 class="h-l">Two homes, <em>read the same way.</em></h2>
      <p class="lede hwa-lede">Invented figures, to show how a check and a score read. Neither is a real home.</p>
      <div class="hwa-exs">
        <div class="hwa-ex"><span class="label">Example, not a real home</span><h3 class="h-s">An apartment phase with an unpriced charge</h3>
          ${scoreCard(ex1, s, null, { scoreOnly: true })}${checkRow(EX_COST, byN(19), s, true)}${recList(EX_COST.recs, s)}</div>
        <div class="hwa-ex"><span class="label">Example, not a real home</span><h3 class="h-s">A plot that is B-khata</h3>
          ${scoreCard(ex2, s, null, { scoreOnly: true })}<p>Without the Red the sum would give ${ex2.raw}. A Red on a gate check caps it at 29, whatever else is Green.</p>${checkRow(EX_KHATA, byN(1), s, true)}${recList(EX_KHATA.recs, s)}</div>
      </div>
    </div></section>
    <section class="sec"><div class="wrap">
      <h2 class="h-m">The rules we check against</h2>
      <p class="lede hwa-lede">As we read them on ${esc(day(RULES_ON))}. Rules change, and we update this list and the checks with them.</p>
      <ul class="hwa-rules">
        <li><b>Civic body.</b> The Greater Bengaluru Authority replaced the BBMP from 2 Sep 2025, with five corporations: Central, North, East, West and South.</li>
        <li><b>e-Khata.</b> Builders register an e-Khata for each flat before transfer from 1 Jul 2025, and e-Khata is needed for plan approvals. Conversion from B-khata to A-khata needs an e-Khata from 1 Nov 2025 and is open to sites and houses, not apartments.</li>
        <li><b>Lake buffers.</b> Since the 2025 amendment, notified in Feb 2026, the buffer depends on the lake’s size, with 30 m only above 100 acres. Before, it was 30 m for all lakes.</li>
        <li><b>Drain buffers.</b> The Oct 2025 notification set 15 m for primary, 10 m for secondary and 5 m for tertiary drains. Before, 50, 35 and 25 m.</li>
        <li><b>Open case.</b> The High Court has issued notices on a petition against the lake and drain changes. We show where a site sits inside the older lines until it is decided.</li>
        <li><b>Stamp duty and registration.</b> 5% stamp duty, 2% registration and about 0.6% cess, on the higher of the agreement value or the guidance value. We read the guidance value on Kaveri on the day we check.</li>
      </ul>
    </div></section>` + cta('Want a home looked at this way? Ask for a second opinion.');
    return 'How we assess';
  }

  /* ================= The Yes Test: the buyer's own check, on the same 32 ================= */
  // Sections 7 to 10: one review journey. The YES Test starts with "What are you deciding today?", offers the three quick
  // checks with all 32 on demand, works for a home outside the selection and without an account, and puts the most important
  // open question first, with visit readiness and payment readiness apart. Answers are the buyer's own and stay in this tab
  // (sessionStorage) unless they choose to share them, after seeing exactly what would be shared.
  const RV = window.BLReviewCore;
  const MOMENTS = [['visit', 'Before you visit'], ['negotiate', 'Before you negotiate'], ['pay', 'Before you pay an EOI or booking amount']];
  const fits = (c, kind) => !kind || c[KCOL[kind]] !== 'no';
  const ALL = MOMENTS.flatMap(([m]) => CHECKS.filter(c => c.when === m));
  // The checks asked for a home: those that fit its kind, or all of them when no home is chosen
  const kindOf = home => { const l = home && byId(home); return l ? KIND[l.type] || '' : ''; };
  const orderOf = state => ALL.filter(c => fits(c, kindOf(state.home)));
  const KEY = 'brickloop-yes-32';
  const fresh = (home = '', decision = '') => ({ home, outside: '', decision, answers: {}, index: -1, quick: true, found: null, sharing: false });
  let yt = fresh();
  function restore() {
    try {
      const x = JSON.parse(sessionStorage.getItem(KEY));
      if (!x || typeof x.home !== 'string' || (x.home && !byId(x.home))) return fresh();
      const a = fresh(x.home, RV && RV.decisionOf(x.decision) ? x.decision : '');
      if (!x.home && typeof x.outside === 'string') a.outside = x.outside.slice(0, 120);
      for (const c of orderOf(a)) if (['yes','no','ns'].includes(x.answers?.[c.n])) a.answers[c.n] = x.answers[c.n];
      a.quick = !!x.quick;
      if (Number.isInteger(x.index) && x.index >= 0 && x.index <= orderOf(a).length) a.index = x.index;
      return a;
    } catch { return fresh(); }
  }
  function saveYes() {
    const {home, outside, decision, answers, index, quick} = yt;
    try { sessionStorage.setItem(KEY, JSON.stringify({home,outside,decision,answers,index,quick})); } catch {}
  }
  // The three quick checks: K-RERA registration, the full price and the commute
  const shortOf = state => orderOf(state).filter(c => [6,19,23].includes(c.n));
  const homeName = state => byId(state.home)?.name || (state.outside ? state.outside + ' (outside our selection)' : 'A home outside the selection');
  const openItems = state => orderOf(state).filter(c => ['no','ns'].includes(state.answers[c.n]));
  const nextItems = state => orderOf(state).filter(c => !state.answers[c.n]);
  const status = a => ({yes:'Yes', ns:'Not sure', no:'No'})[a] || 'Unchecked';
  const tipOf = c => `Good looks like: ${c.g}. Stop if: ${c.r}.`;
  const decisionName = state => (RV && RV.decisionOf(state.decision) || [])[1] || '';
  // What would go with a second-opinion request, and the box that agrees to share it. Nothing is sent from here.
  const sharePanel = state => {
    const s = RV.shareSummary(orderOf(state), { ...state, homeName: homeName(state) });
    return `<div class="ytshare" id="ytShare" role="group" aria-labelledby="ytShare-h">
      <h3 id="ytShare-h">What we would share</h3>
      <dl class="kv"><div><dt>Home</dt><dd>${esc(s.home)}</dd></div>${s.decision ? `<div><dt>Deciding</dt><dd>${esc(s.decision)}</dd></div>` : ''}
        <div><dt>Your answers</dt><dd>${s.lines.length ? `<ul>${s.lines.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : 'None yet'}</dd></div></dl>
      <p class="fine dk">These are your own answers. Brickloop has not checked them. Nothing is sent until you press Send request on the next step.</p>
      <label class="consent"><input type="checkbox" id="ytShareOk"><span>Share these answers with Brickloop for my second-opinion request.</span></label>
      <div class="bl-actions"><button class="btn" type="button" data-ytsend>Continue to the request</button><button class="lk" type="button" data-ytshare-x>Not now</button></div>
      <p class="hint">Leave the box empty to ask without them. Your answers then stay in this tab.</p></div>`;
  };
  const readyCard = (k, r) => {
    const counts = [r.no && `${r.no} No`, r.notSure && `${r.notSure} not sure`, r.unanswered && `${r.unanswered} not answered`].filter(Boolean).join(', ');
    return `<div class="ytready yr-${r.state}"><p class="eyebrow">${k === 'visit' ? 'Visit readiness' : 'Payment readiness'}</p><p class="yrs">${esc(RV.READY_SAYS[k][r.state])}</p>
      <p class="mute">${esc(counts || `All ${r.total} answered Yes`)}. From your answers, not checked by Brickloop.</p></div>`;
  };
  function drawYes(focus = true) {
    const box = $('#yt'); if (!box) return;
    const order = orderOf(yt), seq = yt.quick ? shortOf(yt) : order;
    const answered = order.filter(c => yt.answers[c.n]).length;
    if (yt.index < 0) {
      box.innerHTML = `<div class="ytq ytstart">
        <fieldset class="chips ytdec"><legend class="ytt" tabindex="-1">What are you deciding today?</legend>${RV.DECISIONS.map(([k, t], i) =>
          `<label><input type="radio" name="ytDecision" value="${k}" id="ytd-${i}"${yt.decision === k ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('')}</fieldset>
        <label class="sel ytsel"><span>Which home? · optional</span><select id="ytHome"><option value="">A home outside our selection</option>${L.map(l => `<option value="${esc(l.id)}"${yt.home === l.id ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>
        <label class="inp ytout"${yt.home ? ' hidden' : ''}><span>Project name · optional</span><input id="ytOutside" maxlength="120" autocomplete="off" value="${esc(yt.outside)}"></label>
        <div class="bl-actions"><button class="btn" data-start="quick">Three quick checks</button><button class="lk" data-start="all">All ${order.length} checks</button></div>
        <p class="yttip">Start with registration, the full price and your commute. No account needed. Your answers stay in this tab unless you choose to share them.</p></div>`;
    } else if (yt.index >= seq.length) {
      const open = openItems(yt), rest = nextItems(yt), lead = RV.leadItem(order, yt.answers, yt.decision || 'pay'), rd = RV.readiness(order, yt.answers);
      box.innerHTML = `<div class="ytres"><p class="eyebrow">${esc(homeName(yt))} · ${answered} of ${order.length} answered${decisionName(yt) ? ' · ' + esc(decisionName(yt)) : ''}</p>
        ${lead ? `<div class="ytlead${lead.serious ? ' serious' : ''}"><p class="eyebrow">${lead.answer ? 'Settle this first' : 'Next question'}</p>
          <h2 class="h-l" tabindex="-1">${esc(lead.check.ask)}</h2>
          <p><span class="chip ${lead.answer === 'no' ? 'no' : lead.answer === 'ns' ? 'ns' : ''}">${esc(status(lead.answer))}</span> ${esc(lead.next)}</p>
          ${lead.serious ? '<p class="ytstop">A gate check answered No stops a payment on its own, however well the rest of the home fits you.</p>' : ''}</div>`
          : `<h2 class="h-l" tabindex="-1">Your checklist is complete.</h2>`}
        <div class="ytready2">${readyCard('visit', rd.visit)}${readyCard('payment', rd.payment)}</div>
        <p class="lede">These are your answers, not a score for any home. Only a reviewed Decision Note contains an advisor’s recommendation.</p>
        ${MOMENTS.map(([m,t]) => {
          const group = open.filter(c => c.when === m && c !== (lead && lead.check));
          return group.length ? `<div class="ytg"><h3>${t}</h3><ul>${group.map(c => `<li><span class="chip ${yt.answers[c.n] === 'no' ? 'no' : 'ns'}">${status(yt.answers[c.n])}</span><div><b>${esc(c.ask)}</b><p>${esc(tipOf(c))}</p></div></li>`).join('')}</ul></div>` : '';
        }).join('')}
        <div class="bl-actions">${rest.length ? `<button class="btn" data-continue>Continue · ${rest.length} left</button>` : ''}
          <a class="lk" href="#/decision-note/mine">Review my answers</a><button class="lk" data-ytshare aria-expanded="${yt.sharing}" aria-controls="ytShare">Ask for a second opinion</button>
          <button class="lk" data-clear>Start again</button></div>
        ${yt.sharing ? sharePanel(yt) : ''}</div>`;
    } else {
      const c = seq[yt.index], m = MOMENTS.find(x => x[0] === c.when)[1];
      let proof = '';
      if (yt.found) {
        const s = { kind: 'phase', ref: '' }, r = resolve(yt.found, c.n, s), col = rating(yt.found, c.n, s, yt.found.stored && yt.found.stored.growth_data_on);
        proof = `<div class="ytfound"><p class="eyebrow">What Brickloop found · ${esc(yt.found.phase)}, reviewed ${esc(day(yt.found.approved))}</p><div class="atags">${chipRate(col)}${r && r.row ? chipEv(r.row.evidence_status) : ''}</div>${r && r.row && r.row.buyer_implication ? `<p>${esc(r.row.buyer_implication)}</p>` : ''}</div>`;
      } else if (yt.home) proof = '<p class="ytfound ytnone">Score pending for this home. Nothing here has been checked by Brickloop yet.</p>';
      box.innerHTML = `<div class="ytq">
        <p class="eyebrow">${esc(homeName(yt))} · ${esc(m)} · ${yt.index+1} of ${seq.length}</p>
        <h2 class="ytt" tabindex="-1">${esc(c.ask)}</h2>
        <dl class="ytcrit"><div class="g"><dt>Good looks like</dt><dd>${esc(c.g)}</dd></div><div class="y"><dt>Settle first</dt><dd>${esc(c.y)}</dd></div><div class="r"><dt>Stop</dt><dd>${esc(c.r)}</dd></div></dl>
        ${proof}
        <div class="yta" role="group" aria-label="Your answer">${['yes','ns','no'].map(k => `<button data-yt="${k}" aria-pressed="${yt.answers[c.n]===k}">${status(k)}</button>`).join('')}</div>
        <div class="bl-actions"><button class="lk" data-ytback>Back</button>${answered ? '<a class="lk" href="#/decision-note/mine">Review my answers</a>' : ''}<button class="lk" data-clear>Start again</button></div></div>`;
    }
    if (focus) {
      ($('h2', box) || $('.ytt', box))?.focus({preventScroll:true});
      box.scrollIntoView({block:'start',behavior:U.reduce?'auto':'smooth'});
    }
  }
  async function refreshYes(focus) {
    const snapshot = yt, box = $('#yt');
    drawYes(focus);
    if (snapshot.home && snapshot.index >= 0) {
      const xs = await load(snapshot.home);
      if (snapshot !== yt || !box?.isConnected || !xs.length) return;
      snapshot.found = xs.length === 1 ? xs[0] : null;
      if (snapshot.found) drawYes(false);
    }
  }
  function yes(v, id) {
    yt = restore();
    if (id && byId(id) && id !== yt.home) yt = fresh(id, yt.decision);
    if (id && !byId(id)) yt = fresh();
    v.innerHTML = `<section class="yt dark"><div class="wrap">
      <div class="ythead"><p class="eyebrow">The YES Test</p><h1 class="h-hero">What’s still <em>open?</em></h1><p class="lede">Check a home before a visit, negotiation or payment, on the same checks Brickloop uses. It shows what remains open; a reviewed Decision Note gives a recommendation. <a class="lk" href="#/how-we-assess">How we assess</a></p></div>
      <div id="yt" aria-live="polite"></div></div></section>`;
    refreshYes(false);
    return 'The YES Test';
  }
  document.addEventListener('change', e => {
    if (e.target.id === 'ytHome') { const o = $('.ytout'); if (o) o.hidden = !!e.target.value; }
    if (e.target.name === 'ytDecision') { yt.decision = e.target.value; saveYes(); }
  });
  document.addEventListener('input', e => { if (e.target.id === 'ytOutside') { yt.outside = e.target.value.slice(0, 120); saveYes(); } });
  document.addEventListener('click', e => {
    const t = e.target.closest('#yt button'); if (!t) return;
    const seq = yt.quick ? shortOf(yt) : orderOf(yt);
    if (t.dataset.start) {
      const home = $('#ytHome').value, outside = home ? '' : ($('#ytOutside')?.value || '').trim().slice(0, 120);
      const dec = ($('input[name="ytDecision"]:checked') || {}).value || yt.decision || 'visit';
      if (home !== yt.home) yt = fresh(home, dec);
      yt.decision = dec; yt.outside = outside;
      yt.index = 0; yt.quick = t.dataset.start === 'quick';
    } else if (t.dataset.yt && seq[yt.index]) {
      yt.answers[seq[yt.index].n] = t.dataset.yt;
      do { yt.index++; } while (seq[yt.index] && yt.answers[seq[yt.index].n]);
    } else if (t.hasAttribute('data-continue')) {
      yt.quick = false; yt.index = orderOf(yt).findIndex(c => !yt.answers[c.n]);
    } else if (t.hasAttribute('data-ytback')) yt.index--;
    else if (t.hasAttribute('data-clear')) yt = fresh();
    else if (t.hasAttribute('data-ytshare')) { yt.sharing = !yt.sharing; drawYes(false); if (yt.sharing) $('#ytShare-h')?.focus?.(); return; }
    else if (t.hasAttribute('data-ytshare-x')) { yt.sharing = false; drawYes(false); $('[data-ytshare]')?.focus(); return; }
    else if (t.hasAttribute('data-ytsend')) {
      // Answers go into the request only when the box is ticked. The request form still asks for its own consent to be contacted.
      const agreed = $('#ytShareOk')?.checked, s = RV.shareSummary(orderOf(yt), { ...yt, homeName: homeName(yt) });
      if (window.BLLead) window.BLLead.open('second_opinion', { project: yt.home || '', home: yt.home ? '' : (yt.outside || ''), help: 'review',
        open: agreed && s.lines.length ? 'YES Test (self-reported) · ' + (s.decision ? s.decision + ' · ' : '') + s.text : '', openAgreed: !!agreed }, t);
      return;
    }
    else return;
    saveYes();
    if (t.dataset.start) refreshYes(true); else drawYes();
  });

  // The Decision Note opens with the action, the trade-off and what would reverse it; evidence, reviewer, fees, scope
  // and review date open on demand. The page here is a clearly labelled example, kept apart from client notes, which live
  // only in the buyer's account (#/opinion/…, owner-only).
  const noteLeadHtml = (action, tradeoff, reversal) => `<div class="dn-lead">
    <div><p class="eyebrow dk">What we recommend</p><p class="dn-act">${esc(action)}</p></div>
    <div><p class="eyebrow dk">The trade-off</p><p>${esc(tradeoff)}</p></div>
    <div><p class="eyebrow dk">What would change this</p><p>${esc(reversal)}</p></div></div>`;
  const ABOUT_FEES = 'For a channel partnership, the developer may pay Brickloop if a purchase goes ahead, which gives us a financial interest in the sale. Ask which homes carry a commission and whether you owe a separate advisory fee, and confirm any terms in writing before committing.';
  function note(v, mode) {
    const state = restore(), mine = mode === 'mine' && Object.keys(state.answers).length;
    const example = `<article class="bl-note dn">
      <p class="label">Fictional example · not a client record</p>
      <h2 class="h-l">Two 3 BHK homes</h2>
      ${noteLeadHtml('Visit the smaller home first, and pay nothing until the complete quote and a written legal review are in hand.',
        'Home A gives up a dedicated study. Home B misses the 30-minute school run and may go over the ₹1.80 crore ceiling.',
        'Reconsider Home B if a school bus solves the morning journey and its final price stays within ₹1.80 crore.')}
      <details class="dn-more"><summary>Evidence</summary><dl>
        <div><dt>Home A · ₹1.74 Cr</dt><dd>The smaller bedroom fits a desk. A weekday school run took 22 minutes (observed). The written quote includes parking (document).</dd></div>
        <div><dt>Home B · ₹1.79 Cr quoted</dt><dd>A separate study gives both parents room to work. Parking is unpriced. The school run took 39 minutes (observed).</dd></div>
        <div><dt>What the family told us</dt><dd>They want a study and a school run under 30 minutes. Their firm all-in ceiling is ₹1.80 crore.</dd></div></dl></details>
      <details class="dn-more"><summary>Reviewer</summary><p>In a real note: prepared by your Brickloop advisor and reviewed by a Super Admin before it is shared with your account.</p></details>
      <details class="dn-more"><summary>Fees</summary><p>${esc(ABOUT_FEES)} <a class="lk" href="#/about">About and fees</a></p></details>
      <details class="dn-more"><summary>Scope</summary><p>Two named units, their quotes and the buyer’s commute. Not a legal opinion or a valuation.</p></details>
      <details class="dn-more"><summary>Review date</summary><p>A real note shows the date it was shared and is marked out of date after ${RV ? RV.STALE_DAYS : 90} days, when a quote expires, or when Brickloop publishes a revised assessment.</p></details>
      </article>`;
    const order = orderOf(state);
    const list = mine ? `<article class="bl-note"><p class="eyebrow dk">Personal checklist · Self-reported</p><h2 class="h-l">${esc(homeName(state))}</h2>
      <p>${openItems(state).length} open · ${nextItems(state).length} unchecked. An advisor has not reviewed these answers.</p>
      <dl>${order.map((c,i) => `<div><dt>${esc(c.t)}<br><button class="lk" data-revisit="${i}">${status(state.answers[c.n])} · Edit</button></dt><dd>${esc(c.ask)}${state.answers[c.n] !== 'yes' ? '<p>'+esc(tipOf(c))+'</p>' : ''}</dd></div>`).join('')}</dl></article>` : example;
    v.innerHTML = `<section class="sec"><div class="wrap bl-paper">
      <p class="eyebrow dk">Brickloop Advisors</p><h1 class="h-xl">${mine?'Your YES Test':'The Decision Note'}</h1>
      <p class="bl-intro">${mine?'Your working list, saved in this tab.':'A reviewed recommendation on the homes you’ve shortlisted: the action, the trade-off and what could change it.'}</p>
      ${list}
      <div class="bl-actions">${mine ? '<a class="btn" href="#/yes-test">Back to the YES Test</a>' : '<button class="btn" data-lead="second_opinion" data-title="Request a Decision Note">Ask for a Decision Note</button>'}<button class="lk" data-print-note>Print or save PDF</button>
        <a class="lk" href="${mine?'#/decision-note':'#/yes-test'}">${mine?'Read an example Decision Note':'Take the YES Test'}</a>
        ${!mine && Object.keys(state.answers).length ? '<a class="lk" href="#/decision-note/mine">My checklist</a>' : ''}
      </div>
      <p class="bl-after">A Decision Note written for you is in <a class="lk" href="#/account">your account</a>, where only you can read it. <a class="lk" href="#/about">Who reviews it and who pays</a></p>
    </div></section>`;
    v.querySelectorAll('[data-revisit]').forEach(b => b.onclick = () => {
      yt = state; yt.quick = false; yt.index = +b.dataset.revisit; saveYes(); location.hash = '#/yes-test';
    });
    return mine ? 'My checklist' : 'Decision Note';
  }
  // Print or save PDF: everything opens first, so the PDF carries the evidence, reviewer, fees, scope and review date.
  document.addEventListener('click', e => { if (e.target.closest('[data-print-note]')) { document.querySelectorAll('details.dn-more, details.cpanel').forEach(d => { d.open = true; }); window.print(); } });

  window.BLAssess = { CHECKS, AREAS, RATE, EV, EV_SAYS, FD, RC, SCOPE, KIND, BAND, GBAND, INFRA, INFRA_KIND, NEGOTIATE, PAST, isGrowth, what, day, inr, stale, load, corridor, shape,
    resolve, rating, compute, result, scopesOf, costsFor, full, summary, scoreCard, recList, checkRow, chipRate, chipEv, chipFd, pending, corridorPanel, prop, compare, how, yes, note, noteLeadHtml, ABOUT_FEES,
    clear: () => { cache.clear(); ccache.clear(); } };
  // A property page drawn before this file loaded still shows its placeholder: fill it now
  const pb = document.getElementById('p-assess-body'), pm = /^#home\/([a-z0-9-]+)$/.exec(location.hash), pl = pb && pm && U.byId(pm[1]);
  if (pl && !pb.querySelector('.asum, .apend')) prop(pl, pb);
})();
