// The real Worker with a stand-in for Workers AI, so tests need no Cloudflare account.
// Test "images" are text such as "jpeg|scrambled|messy": the style and quality the model reports.
// "slow" takes a moment, "toast" is not an egg, "down" is a model that fails, and "odd" one that ignores the format.
// The Oracle's model is down for hard-boiled eggs, so those are read from the book.
import worker from '../src/worker.js';

// The model's failures end when this is asked for, so a retry can work.
let down = true;

const AI = {
  async run(model, { messages }) {
    const [{ text: prompt }, image] = messages[0].content;
    let reply;
    if (image) {
      const [, style, quality] = atob(image.image_url.url.split(',')[1]).split('|');
      if (style === 'down' && down) throw new Error('AI unavailable');
      if (style === 'slow') await new Promise((r) => setTimeout(r, 1500));
      reply = style === 'toast' ? { is_egg: false } : style === 'odd' ? { is_egg: true, style: 7, quality: 'legendary', tip: null }
        : { is_egg: true, seen: 'Soft yellow curds.', style: ['down', 'slow'].includes(style) ? 'scrambled' : style, confidence: 'high', quality: quality ?? 'good', summary: `It turned out ${quality ?? 'good'}.`, tip: 'Lower the heat.' };
    } else {
      if (prompt.includes('hard-boiled')) throw new Error('AI unavailable');
      reply = { title: 'A day of soft curds', reading: prompt.match(/The egg: .*/)[0], advice: prompt.includes('mood') ? 'Fits your mood.' : 'Go on.' };
    }
    return { choices: [{ message: { content: `\`\`\`json\n${JSON.stringify(reply)}\n\`\`\`` } }] };
  },
};

export default {
  fetch(request, env, ctx) {
    if (new URL(request.url).pathname === '/api/test/ai-up') { down = false; return new Response('ok'); }
    return worker.fetch(request, { ...env, AI }, ctx);
  },
};
