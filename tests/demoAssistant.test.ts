import { afterEach, describe, expect, it, vi } from 'vitest';
import { getGeneralAnswer, hasPrivateDetails } from '../src/services/demoAssistant';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('SCTN local general answers', () => {
  it('sends one short question to the loopback model', async () => {
    vi.stubEnv('SCTN_DEMO_ASSISTANT_PORT', '8094');
    const model = vi.fn().mockResolvedValue(Response.json({
      choices: [{ message: { content: '  Air scatters blue light more strongly.  ' } }]
    }));
    vi.stubGlobal('fetch', model);

    await expect(getGeneralAnswer('Why is the sky blue?')).resolves.toBe('Air scatters blue light more strongly.');
    const [url, options] = model.mock.calls[0];
    expect(url).toBe('http://127.0.0.1:8094/v1/chat/completions');
    expect(JSON.parse(options.body)).toMatchObject({
      max_tokens: 160,
      messages: [{ role: 'system' }, { role: 'user', content: 'Why is the sky blue?' }]
    });
  });

  it('uses recent public conversation to answer follow-ups', async () => {
    const model = vi.fn().mockResolvedValue(Response.json({ choices: [{ message: { content: 'An example.' } }] }));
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

  it('supplies project facts for SCTN questions only', async () => {
    const model = vi.fn().mockImplementation(async () => Response.json({
      choices: [{ message: { content: 'Open My Correction Requests.' } }]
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

  it('handles an unavailable model and disables general inference in production', async () => {
    const model = vi.fn().mockRejectedValue(new Error('Unavailable'));
    vi.stubGlobal('fetch', model);
    await expect(getGeneralAnswer('Why do leaves change color?')).resolves.toBeNull();
    model.mockClear();
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('SCTN_ASSISTANT_ENABLED', '');
    await expect(getGeneralAnswer('Why do leaves change color?')).resolves.toBeNull();
    expect(model).not.toHaveBeenCalled();
  });

  it('enables the private model endpoint in production when configured', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('SCTN_ASSISTANT_ENABLED', '1');
    vi.stubEnv('SCTN_ASSISTANT_ORIGIN', 'http://assistant:8094');
    const model = vi.fn().mockResolvedValue(Response.json({
      choices: [{ message: { content: 'Moon and Sun gravity cause tides.' } }]
    }));
    vi.stubGlobal('fetch', model);

    await expect(getGeneralAnswer('What causes tides?')).resolves.toContain('gravity');
    expect(model.mock.calls[0][0]).toBe('http://assistant:8094/v1/chat/completions');
    vi.stubEnv('SCTN_ASSISTANT_ORIGIN', 'http://assistant:8094/other');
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

