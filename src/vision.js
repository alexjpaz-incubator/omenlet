// Talks to Workers AI. Whatever the model answers is checked here before anything else uses it.
import { Buffer } from 'node:buffer';

const MODEL = '@cf/google/gemma-4-26b-a4b-it';

export const STYLES = ['scrambled', 'sunny', 'over', 'omelet', 'poached', 'soft-boiled', 'hard-boiled', 'baked', 'other'];
// The model's word for how the cooking went, and the 1 to 5 the app keeps.
const QUALITY = { disaster: 1, messy: 2, okay: 3, good: 4, perfect: 5 };
const CONFIDENCE = ['high', 'medium', 'low'];

const text = (t) => ({ type: 'text', text: t });
const picture = ({ data, type }) => ({ type: 'image_url', image_url: { url: `data:${type};base64,${Buffer.from(data).toString('base64')}` } });

// The one place that talks to the model; swap it here to use another one.
export async function ask(env, content, temperature = 0) {
  const res = await env.AI.run(MODEL, {
    messages: [{ role: 'user', content }],
    max_completion_tokens: 800,
    temperature,
    chat_template_kwargs: { enable_thinking: false },
  });
  const reply = res.choices[0].message.content;
  return JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1));
}

export const str = (v, max = 400) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const oneOf = (list, v, other) => (list.includes(v) ? v : other);

export function cleanReading(r) {
  return {
    style: oneOf(STYLES, r.style, 'other'),
    quality: QUALITY[r.quality] ?? 3,
    confidence: oneOf(CONFIDENCE, r.confidence, 'low'),
    seen: str(r.seen),
    summary: str(r.summary),
    tip: str(r.tip, 200),
  };
}

// What kind of egg dish it is and how well it was cooked. null if there is no cooked egg in the photo.
export async function readEgg(env, image) {
  const reply = await ask(env, [text(`You are a friendly breakfast cook judging a home-cooked egg. Look at the egg dish in this photo. Ignore the plate, the toast and the background.
Reply with JSON only:
{"is_egg": true or false,
 "seen": "<what you can see of the egg, in one or two sentences: shape, color, texture, the yolk, the edges>",
 "style": "scrambled" | "sunny" | "over" | "omelet" | "poached" | "soft-boiled" | "hard-boiled" | "baked" | "other",
 "confidence": "high" | "medium" | "low",
 "quality": "perfect" | "good" | "okay" | "messy" | "disaster",
 "summary": "<one plain sentence for the cook: how it turned out and why>",
 "tip": "<one short thing to try next time, or an empty string if nothing needs fixing>"}
Rules:
- style: "sunny" is fried sunny side up, "over" is fried and flipped (over easy, medium or hard), "baked" covers shirred eggs and frittata, "other" is any egg dish that fits nothing else.
- quality is about how well this style was cooked, not about the photo. "perfect": textbook. "good": small flaws. "okay": edible, clearly uneven. "messy": broken yolk that should be whole, torn, rubbery, browned where it shouldn't be, or scattered on the plate. "disaster": burnt, raw where it shouldn't be, or fallen apart.
- Don't invent flaws. A well-cooked egg gets an empty tip.
- If there is no cooked egg in the photo, reply {"is_egg": false}.`), picture(image)]);
  return reply.is_egg === false ? null : cleanReading(reply);
}
