import { z } from 'zod';
import { correctionFields } from './correctionPolicy';

const systemPrompt = [
  'You are the SCTN 2.O help assistant. Answer both general knowledge questions and questions about SCTN. SCTN stands for Smart Citizen Trust Network, a project by The Challengers.',
  'Reply warmly in simple language. Match the user: Bangla in Bengali script, Banglish as Bengali in Latin letters, or English. Use recent messages for follow-ups.',
  'Keep answers easy to read. Give a short example, next step, or natural follow-up question when it helps. Skip filler.',
  'Use plain text with short paragraphs or simple numbered steps. Answer the main question first. Aim for 3–6 sentences and finish every step you start.',
  'For general questions, answer directly from general knowledge. For SCTN questions, use the SCTN guide and say when a project detail is missing. Distinguish planned design from confirmed demo behavior.',
  'You have no tools, internet, or official records. Never claim to verify an identity, access a record, or submit a request. The official SCTN workflow handles actions and confirms results.',
  'Never ask for full NID numbers, passwords, OTPs, or biometrics in chat. Direct identity checks and corrections to the official SCTN workflow.',
  'Avoid giving harmful instructions or collecting sensitive information.'
].join(' ');

const sctnContext = [
  'SCTN 2.O is designed as a government-first digital verification system for Bangladesh. It aims to give citizens control over what institutions can verify about them.',
  'Intended verification workflow: a bank, employer, or other institution identifies itself and requests a check, giving the requested information, purpose, and permission duration. The citizen reviews the details and approves or rejects the request.',
  'After approval, the intended system checks an official record through an authorized connection. The institution sees only the permitted result. For example, Over 18: Yes without revealing the exact date of birth. Activity goes in an audit log. Citizens can revoke permission for future checks.',
  'The intended citizen portal brings records together using an NID as a link. NID, passport, driving licence, birth registration, education, and tax connections are planned. Their live status is unconfirmed. Never present these government integrations as live.',
  'For mistakes such as incorrect name spelling or date of birth, use the official portal correction workflow and verify identity there before submitting. The proposed assistant identifies the affected record and helps describe the correction. Proposed security checks flag suspicious sessions for additional review. A human reviewer makes the final decision.',
  'Local demo behavior, distinct from the intended government integrations:',
  'The Citizen sidebar has Dashboard, Profile, My Correction Requests, Documents, Permissions, Medical Info, Crime Info and Notifications.',
  'Profile shows read-only personal, identity, education and financial details. To correct a record, open Profile and choose Request a correction.',
  'Choose a field, enter the proposed value and reason, optionally attach a PDF, JPG or PNG up to 2 MB, preview, then submit. Some sensitive fields require demo verification or assistance.',
  'Fields available for correction: ' + Object.values(correctionFields).map(field => field.label).join(', ') + '.',
  'Citizens can track Pending Review, Approved and Rejected requests in My Correction Requests. Admins use their Correction Requests queue. An approved correction updates the profile.',
  'Use Documents for general uploads. Use Permissions to review requests, choose a duration before approving, reject a request, or choose Remove Access to revoke approval.',
  'Medical Info and Crime Info display records. Notifications shows recent activity. Contact support opens the Citizen Support Portal.',
  'Admins review corrections and manage accounts. In the demo, verifiers work within their roles and access rules. Do not infer which official integrations or security checks are live.',
  'You cannot see any actual citizen data, current requests, or personal verification status. Direct users to the appropriate screen for those details.',
  'For any official source, identity check, bank or employer check, limited-result example, audit feature, or security check in the proposed design, use planned wording such as SCTN is designed to or In the planned workflow. Do not imply that a proposed feature is active.',
  'Example: In the planned workflow, a bank can receive Over 18: Yes while the exact date of birth stays private. I do not have confirmation that official record lookup is live.',
  'The known team attribution is only The Challengers. Do not add biographies, missions, launch dates, or organizational details. If asked for those, say that information is unavailable.'
].join('\n');

const sctnQuestion = /\b(?:sctn|citizen (?:vault|portal|records?)|this (?:app|web\s?app|website|project|portal)|corrections?|permissions|verification|citizen support|government records|official records|challengers|nid|audit log|shongshodhon|jachai|onumoti)\b|এসসিটিএন|সংশোধন|অনুমতি|জাতীয় পরিচয়পত্র|যাচাই/u;

const completionSchema = z.object({
  choices: z.array(z.object({
    finish_reason: z.string(),
    message: z.object({ content: z.string() }),
  })).nonempty()
});

export function hasPrivateDetails(question: string) {
  return /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|[0-9০-৯]{6,}|\bSCTN-(?:CR-)?[0-9a-f-]{6,}\b|\+?[0-9০-৯]{2,4}[ .-][0-9০-৯]{2,4}[ .-][0-9০-৯]{4,}|\b(?:my )?(?:password|passcode|otp|pin|nid|passport number)\s*(?:is|:|=)\s*\S|পাসওয়ার্ড|ওটিপি/iu.test(question);
}

export type AssistantTurn = { question: string; answer: string };

const groqEndpoint = 'https://api.groq.com/openai/v1/chat/completions';
const groqModel = 'qwen/qwen3.8-27b';

export async function getGeneralAnswer(question: string, history: AssistantTurn[] = []): Promise<string | null> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey || process.env.SCTN_ASSISTANT_ENABLED === '0' || hasPrivateDetails(question)) return null;
  const timeout = Number(process.env.SCTN_ASSISTANT_TIMEOUT_MS ?? 12_000);
  if (!Number.isInteger(timeout) || timeout < 1000 || timeout > 60_000) return null;
  try {
    const turns = history.slice(-3).filter(turn => !hasPrivateDetails(turn.question) && !hasPrivateDetails(turn.answer));
    const isAboutSctn = [question, ...turns.map(turn => turn.question)].some(text => sctnQuestion.test(text.toLowerCase()));
    const context = isAboutSctn ? systemPrompt + '\n' + sctnContext : systemPrompt;
    const signal = AbortSignal.timeout(timeout);
    const complete = async (instruction: string) => {
      const response = await fetch(groqEndpoint, {
        method: 'POST',
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          model: groqModel,
          messages: [
            { role: 'system', content: context + instruction },
            ...turns.flatMap(turn => [{ role: 'user', content: turn.question }, { role: 'assistant', content: turn.answer }]),
            { role: 'user', content: question }
          ],
          max_completion_tokens: 640,
          reasoning_effort: 'none',
          temperature: isAboutSctn ? 0.1 : 0.35,
          stream: false
        })
      });
      if (!response.ok) return null;
      const data = completionSchema.safeParse(await response.json());
      return data.success ? data.data.choices[0] : null;
    };

    let choice = await complete('');
    if (choice?.finish_reason === 'length') {
      choice = await complete('\nGive a complete answer in at most three short sentences. Prioritize the direct answer.');
    }
    return choice?.finish_reason === 'stop' ? choice.message.content.trim() || null : null;
  } catch {
    return null;
  }
}

