import { describe, it, expect } from 'vitest';
import { consentAllowsRule } from '../src/controllers/verifierController';
import { allowsMedicalVisits } from '../src/utils/consentHelper';

// consentAllowsRule decides whether an approved consent (a JSON array of granted
// data categories) permits a verifier to evaluate a specific zero-knowledge field.
describe('consentAllowsRule', () => {
  it('allows any field when consent grants "all" or "full profile"', () => {
    expect(consentAllowsRule(JSON.stringify(['all']), 'age')).toBe(true);
    expect(consentAllowsRule(JSON.stringify(['full profile']), 'income')).toBe(true);
  });

  it('matches a field to its scope category', () => {
    expect(consentAllowsRule(JSON.stringify(['financial']), 'income')).toBe(true);
    expect(consentAllowsRule(JSON.stringify(['identity']), 'age')).toBe(true);
    expect(consentAllowsRule(JSON.stringify(['medical']), 'blood_type')).toBe(true);
  });

  it('denies a field outside the granted scope', () => {
    expect(consentAllowsRule(JSON.stringify(['education']), 'income')).toBe(false);
    expect(consentAllowsRule(JSON.stringify(['medical']), 'cgpa')).toBe(false);
  });

  it('falls back to comma-splitting when consent is not valid JSON', () => {
    expect(consentAllowsRule('financial,medical', 'income')).toBe(true);
  });
});

describe('allowsMedicalVisits', () => {
  it('accepts broad medical consent and explicit medical history', () => {
    expect(allowsMedicalVisits('[" Medical Info "]')).toBe(true);
    expect(allowsMedicalVisits('basic,medical history')).toBe(true);
  });

  it('denies basic identity, narrower medical fields, and unrecognized scopes', () => {
    expect(allowsMedicalVisits('["basic","allergies","blood type"]')).toBe(false);
    expect(allowsMedicalVisits('["non-medical"]')).toBe(false);
    expect(allowsMedicalVisits('"medical"')).toBe(false);
  });
});
