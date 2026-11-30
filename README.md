# Hemp Voice — Congressional Contact Form Matrix

Generates a nationwide matrix of serving U.S. House and Senate members and the `contact_form` URLs made available by the public-domain `unitedstates/congress-legislators` project. These are **source-provided URLs, not independently verified, functional form submissions**.

## Build the complete matrix (GitHub)
1. Add this folder's contents to your `hemp-voice-backend` GitHub repository, preserving `.github/workflows/refresh-contacts.yml`.
2. In GitHub select **Actions → Refresh congressional contact matrix → Run workflow**.
3. Once it succeeds, download `data/congress_contact_matrix.csv` (or `.json`). A scheduled job will then refresh the directory daily.
4. If GitHub Actions has read-only permissions in your repository, enable workflow read/write permissions or download the generated artifacts with a modified workflow.

## Build locally
`pip install -r requirements.txt`
`python build_matrix.py --as-of 2026-11-30`

## Data fields
`bioguide_id, chamber, state, district, legislator, party, contact_form_url, official_website, phone, form_url_status, automation_status, captcha_status, last_verified_utc, source_url`

The contact-form URL column is intentionally empty where the public source lacks one. **Do not substitute the member's homepage and label it a direct contact form.** `automation_status` is always `NOT TESTED`; `captcha_status` is always `UNKNOWN`. A successful HTTP response does not mean a form was submitted successfully. The 119th Congress is serving through January 2027; regenerate after membership changes.

## API integration
Your Vercel backend can import the generated JSON as a static snapshot keyed by `bioguide_id`. Never trust the state abbreviation alone to pick a House member; district/address matching remains necessary. Avoid collecting data about customers who have not affirmatively authorized the political outreach, and never attempt to circumvent CAPTCHA or office anti-bot controls.

Original data: https://github.com/unitedstates/congress-legislators
Source feed: https://raw.githubusercontent.com/unitedstates/congress-legislators/main/legislators-current.yaml
