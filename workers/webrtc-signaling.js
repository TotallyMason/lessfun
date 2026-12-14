export default {
  async fetch(request, env, ctx) {
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    if (request.method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });
    }

    try {
      const body = await request.json();
      const { action, roomId, peerId, targetId, offer, answer, candidate } = body;

      // Store in KV with roomId as prefix
      const kv = env.WEBRTC_SIGNALING;

      switch (action) {
        case 'join': {
          // Register peer in room
          const peersKey = `room:${roomId}:peers`;
          let peers = JSON.parse(await kv.get(peersKey) || '[]');
          if (!peers.includes(peerId)) {
            peers.push(peerId);
            await kv.put(peersKey, JSON.stringify(peers));
          }
          // Notify others
          return new Response(JSON.stringify({ peers: peers.filter(p => p !== peerId) }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
        }

        case 'leave': {
          const peersKey = `room:${roomId}:peers`;
          let peers = JSON.parse(await kv.get(peersKey) || '[]');
          peers = peers.filter(p => p !== peerId);
          await kv.put(peersKey, JSON.stringify(peers));
          return new Response(JSON.stringify({ success: true }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
        }

        case 'offer': {
          // Store offer for target peer
          const offerKey = `room:${roomId}:offer:${targetId}:${peerId}`;
          await kv.put(offerKey, JSON.stringify({ offer, from: peerId }), { expirationTtl: 30 });
          return new Response(JSON.stringify({ success: true }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
        }

        case 'answer': {
          const answerKey = `room:${roomId}:answer:${targetId}:${peerId}`;
          await kv.put(answerKey, JSON.stringify({ answer, from: peerId }), { expirationTtl: 30 });
          return new Response(JSON.stringify({ success: true }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
        }

        case 'candidate': {
          const candidateKey = `room:${roomId}:candidate:${targetId}:${peerId}:${Date.now()}`;
          await kv.put(candidateKey, JSON.stringify({ candidate, from: peerId }), { expirationTtl: 30 });
          return new Response(JSON.stringify({ success: true }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
        }

        case 'poll': {
          // Long-poll for signaling messages
          const results = { offers: [], answers: [], candidates: [] };

          // Check for offers
          const offerPrefix = `room:${roomId}:offer:${peerId}:`;
          const offerList = await kv.list({ prefix: offerPrefix });
          for (const key of offerList.keys) {
            const data = await kv.get(key.name);
            if (data) results.offers.push(JSON.parse(data));
            await kv.delete(key.name);
          }

          // Check for answers
          const answerPrefix = `room:${roomId}:answer:${peerId}:`;
          const answerList = await kv.list({ prefix: answerPrefix });
          for (const key of answerList.keys) {
            const data = await kv.get(key.name);
            if (data) results.answers.push(JSON.parse(data));
            await kv.delete(key.name);
          }

          // Check for candidates
          const candidatePrefix = `room:${roomId}:candidate:${peerId}:`;
          const candidateList = await kv.list({ prefix: candidatePrefix });
          for (const key of candidateList.keys) {
            const data = await kv.get(key.name);
            if (data) results.candidates.push(JSON.parse(data));
            await kv.delete(key.name);
          }

          return new Response(JSON.stringify(results), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
        }

        default:
          return new Response(JSON.stringify({ error: 'Unknown action' }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
      }
    } catch (e) {
      return new Response(JSON.stringify({ error: e.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
  }
};