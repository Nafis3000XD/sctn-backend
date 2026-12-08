import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getGeneralAnswer, hasPrivateDetails } from '../src/services/groqAssistant';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('SCTN Groq general answers', () => {
  beforeEach(() => {
    vi.stubEnv('GROQ_API_KEY', 'test-groq-key');
    vi.stubEnv('SCTN_ASSISTANT_ENABLED', '');
  });
  it('sends an authenticated Qwen 3.8 request to Groq', async () => {
    const model = vi.fn().mockResolvedValue(Response.json({
      choices: [{ finish_reason: 'stop', message: { content: '  Air scatters blue light more strongly.  ' } }]
    }));
    vi.stubGlobal('fetch', model);

    await expect(getGeneralAnswer('Why is the sky blue?')).resolves.toBe('Air scatters blue light more strongly.');
    const [url, options] = model.mock.calls[0];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(options.headers.Authorization).toBe('Bearer test-groq-key');
    expect(JSON.parse(options.body)).toMatchObject({
      model: 'qwen/qwen3.8-27b',
      max_completion_tokens: 640,
      reasoning_effort: 'none',
      messages: [{ role: 'system' }, { role: 'user', content: 'Why is the sky blue?' }]
    });
  });

  it('uses recent public conversation to answer follow-ups', async () => {
    const model = vi.fn().mockResolvedValue(Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'An example.' } }] }));
    vi.stubGlobal('fetch', model);
    await getGeneralAnswer('Can you give an example?', [
      { question: 'An older question', answer: 'An older answer' },
      { question: 'What is SCTN?', answer: 'SCTN is a citizen portal.' },
      { question: 'My OTP is 123456', answer: 'Private' },
      { question: 'How do permissions work?', answer: 'Open Permissions to see requests.' }
    ]);

    const { messages } = JSON.parse(model.mock.calls[0][1].body);
    expect(messages[0].content).toContain('Profile shows read-only');
    expect(messages.slice(1)).toEqual([
      { role: 'user', content: 'What is SCTN?' },
      { role: 'assistant', content: 'SCTN is a citizen portal.' },
      { role: 'user', content: 'How do permissions work?' },
      { role: 'assistant', content: 'Open Permissions to see requests.' },
      { role: 'user', content: 'Can you give an example?' },
    ]);
  });

  it('retries a truncated completion and returns only the completed answer', async () => {
    const truncated = () => Response.json({ choices: [{ finish_reason: 'length', message: { content: 'First, open' } }] });
    const model = vi.fn().mockImplementation(truncated)
      .mockImplementationOnce(truncated)
      .mockResolvedValueOnce(Response.json({
        choices: [{ finish_reason: 'stop', message: { content: 'Open Permissions to see requests.' } }],
      }));
    vi.stubGlobal('fetch', model);

    await expect(getGeneralAnswer('How do permissions work?')).resolves.toBe('Open Permissions to see requests.');
    expect(JSON.parse(model.mock.calls[1][1].body).messages[0].content).toContain('at most three short sentences');
    expect(model.mock.calls[0][1].signal).toBe(model.mock.calls[1][1].signal);
    await expect(getGeneralAnswer('How do permissions work?')).resolves.toBeNull();
    expect(model).toHaveBeenCalledTimes(4);
  });

  it('supplies project facts for SCTN questions only', async () => {
    const model = vi.fn().mockImplementation(async () => Response.json({
      choices: [{ finish_reason: 'stop', message: { content: 'Open My Correction Requests.' } }]
    }));
    vi.stubGlobal('fetch', model);

    await getGeneralAnswer('What fields does this webapp support?');
    await getGeneralAnswer('What causes tides?');

    const prompt = (index: number) => JSON.parse(model.mock.calls[index][1].body).messages[0].content;
    expect(prompt(0)).toContain('Profile shows read-only');
    expect(prompt(0)).toContain('Passport number');
    expect(prompt(0)).toContain('Smart Citizen Trust Network, a project by The Challengers');
    expect(prompt(0)).toContain('Their live status is unconfirmed');
    expect(prompt(0)).toContain('Over 18: Yes');
    expect(prompt(0)).toContain('A human reviewer makes the final decision');
    expect(prompt(1)).not.toContain('Profile shows read-only');
  });

  it('handles an unavailable API and never sends requests without a key', async () => {
    const model = vi.fn().mockRejectedValue(new Error('Unavailable'));
    vi.stubGlobal('fetch', model);
    await expect(getGeneralAnswer('Why do leaves change color?')).resolves.toBeNull();
    model.mockClear();
    vi.stubEnv('GROQ_API_KEY', '   ');
    await expect(getGeneralAnswer('Why do leaves change color?')).resolves.toBeNull();
    expect(model).not.toHaveBeenCalled();
  });

  it('uses Groq in production and blocks private data at the provider boundary', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const model = vi.fn().mockResolvedValue(Response.json({
      choices: [{ finish_reason: 'stop', message: { content: 'Moon and Sun gravity cause tides.' } }]
    }));
    vi.stubGlobal('fetch', model);

    await expect(getGeneralAnswer('What causes tides?')).resolves.toContain('gravity');
    await expect(getGeneralAnswer('My NID is 1234567890')).resolves.toBeNull();
    await expect(getGeneralAnswer('Call me at +880 1712 345678')).resolves.toBeNull();
    vi.stubEnv('SCTN_ASSISTANT_ENABLED', '0');
    await expect(getGeneralAnswer('What causes tides?')).resolves.toBeNull();
    expect(model).toHaveBeenCalledTimes(1);
  });
  it('detects personal details before inference', () => {
    expect(hasPrivateDetails('The code is ১২৩৪৫৬')).toBe(true);
    expect(hasPrivateDetails('Email me at test@example.invalid')).toBe(true);
    expect(hasPrivateDetails('My passcode: private-value')).toBe(true);
    expect(hasPrivateDetails('What causes the tides?')).toBe(false);
  });
});

