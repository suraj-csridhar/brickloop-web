/* Public settings for the Brickloop app. The publishable key is meant for browsers:
   every table is protected by row-level security in the database. Never put a secret key here. */
window.BL_CONFIG = {
  url: 'https://ddgjrgcjdhcnwpkpmsrf.supabase.co',
  key: 'sb_publishable_UddyWrE_C6XGgHKXPYL4jw_XukaX1mk',
  // One place for the consent wording version: the forms, the account consents and the database records all use it.
  consentVersion: '2026-12-23-v3', // QA 23 Dec: the wording now covers email (an enquiry may give only an email)
  // Assessment numbers. Set either to true to hide that number everywhere and keep the colours by check.
  hideScore: false,
  hideGrowth: false,
  // BL-025: after an enquiry is saved, ask the Edge Function "crm-sync" to send the CRM queue. It takes no data from the page.
  crmSync: true,
};
