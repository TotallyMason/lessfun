// WebRTC Multiplayer Manager for LessFun
// Replaces Supabase Realtime for gameplay with P2P WebRTC

class WebRTCMultiplayer {
  constructor(options = {}) {
    this.signalingUrl = options.signalingUrl || 'https://webrtc-signaling.masonwongyijie-c99.workers.dev';
    this.roomId = null;
    this.peerId = 'peer_' + Math.random().toString(36).substr(2, 9);
    this.peers = new Map(); // peerId -> { pc, dc, connected }
    this.localStream = null;
    this.onPeerConnect = options.onPeerConnect || (() => {});
    this.onPeerDisconnect = options.onPeerDisconnect || (() => {});
    this.onGameState = options.onGameState || (() => {});
    this.onError = options.onError || (console.error);
    this.pollInterval = null;
    this.isHost = false;
    this.gameType = null; // 'racer', 'arcade', etc.
  }

  // STUN/TURN servers for NAT traversal
  getIceServers() {
    return [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      // Add TURN servers for production
      // { urls: 'turn:your-turn-server.com:3478', username: 'user', credential: 'pass' }
    ];
  }

  async createPeerConnection(targetPeerId, isInitiator) {
    const pc = new RTCPeerConnection({
      iceServers: this.getIceServers(),
      iceCandidatePoolSize: 10
    });

    // Data channel for game state
    const dc = isInitiator
      ? pc.createDataChannel('game', { ordered: true, maxRetransmits: 0 })
      : null;

    pc.ondatachannel = (e) => {
      this.setupDataChannel(targetPeerId, e.channel);
    };

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.sendSignal('candidate', targetPeerId, { candidate: e.candidate });
      }
    };

    pc.onconnectionstatechange = () => {
      const peer = this.peers.get(targetPeerId);
      if (peer) {
        peer.connected = pc.connectionState === 'connected';
        if (pc.connectionState === 'connected') {
          this.onPeerConnect(targetPeerId);
        } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
          this.onPeerDisconnect(targetPeerId);
          this.cleanupPeer(targetPeerId);
        }
      }
    };

    this.peers.set(targetPeerId, { pc, dc: isInitiator ? dc : null, connected: false });

    if (isInitiator) {
      this.setupDataChannel(targetPeerId, dc);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.sendSignal('offer', targetPeerId, { offer });
    }

    return pc;
  }

  setupDataChannel(targetPeerId, dc) {
    dc.binaryType = 'arraybuffer';

    dc.onopen = () => {
      console.log(`[WebRTC] Data channel open with ${targetPeerId}`);
    };

    dc.onclose = () => {
      console.log(`[WebRTC] Data channel closed with ${targetPeerId}`);
    };

    dc.onerror = (e) => {
      this.onError(`[WebRTC] Data channel error with ${targetPeerId}:`, e);
    };

    dc.onmessage = (e) => {
      try {
        const msg = JSON.parse(new TextDecoder().decode(e.data));
        this.handleGameMessage(targetPeerId, msg);
      } catch (err) {
        this.onError(`[WebRTC] Failed to parse message from ${targetPeerId}:`, err);
      }
    };

    const peer = this.peers.get(targetPeerId);
    if (peer) peer.dc = dc;
  }

  handleGameMessage(fromPeerId, msg) {
    // Route game-specific messages
    this.onGameState(fromPeerId, msg);
  }

  sendToPeer(targetPeerId, msg) {
    const peer = this.peers.get(targetPeerId);
    if (peer && peer.dc && peer.dc.readyState === 'open') {
      peer.dc.send(new TextEncoder().encode(JSON.stringify(msg)));
      return true;
    }
    return false;
  }

  broadcast(msg, excludePeerId = null) {
    for (const [peerId, peer] of this.peers) {
      if (peerId !== excludePeerId && peer.dc && peer.dc.readyState === 'open') {
        peer.dc.send(new TextEncoder().encode(JSON.stringify(msg)));
      }
    }
  }

  async sendSignal(action, targetPeerId, payload) {
    try {
      await fetch(this.signalingUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, roomId: this.roomId, peerId: this.peerId, targetId: targetPeerId, ...payload })
      });
    } catch (e) {
      this.onError(`[WebRTC] Signal ${action} failed:`, e);
    }
  }

  async pollSignals() {
    try {
      const res = await fetch(this.signalingUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'poll', roomId: this.roomId, peerId: this.peerId })
      });
      const data = await res.json();

      for (const { offer, from } of data.offers || []) {
        if (!this.peers.has(from)) {
          await this.createPeerConnection(from, false);
          const pc = this.peers.get(from).pc;
          await pc.setRemoteDescription(new RTCSessionDescription(offer));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          this.sendSignal('answer', from, { answer });
        }
      }

      for (const { answer, from } of data.answers || []) {
        const peer = this.peers.get(from);
        if (peer && peer.pc.signalingState === 'have-local-offer') {
          await peer.pc.setRemoteDescription(new RTCSessionDescription(answer));
        }
      }

      for (const { candidate, from } of data.candidates || []) {
        const peer = this.peers.get(from);
        if (peer && peer.pc.remoteDescription) {
          try {
            await peer.pc.addIceCandidate(new RTCIceCandidate(candidate));
          } catch (e) {
            // Candidate may arrive before remote description
          }
        }
      }
    } catch (e) {
      this.onError('[WebRTC] Poll failed:', e);
    }
  }

  async joinRoom(roomId, gameType = 'racer') {
    this.roomId = roomId;
    this.gameType = gameType;

    // Join via signaling
    const res = await fetch(this.signalingUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'join', roomId, peerId: this.peerId })
    });
    const { peers } = await res.json();

    this.isHost = peers.length === 0;

    // Connect to existing peers
    for (const existingPeerId of peers) {
      await this.createPeerConnection(existingPeerId, true);
    }

    // Start polling for signals
    this.pollInterval = setInterval(() => this.pollSignals(), 500);

    return { isHost: this.isHost, peerCount: peers.length + 1 };
  }

  async leaveRoom() {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }

    if (this.roomId) {
      await this.sendSignal('leave', null, {});
      this.roomId = null;
    }

    for (const [peerId, peer] of this.peers) {
      if (peer.dc) peer.dc.close();
      if (peer.pc) peer.pc.close();
    }
    this.peers.clear();
  }

  cleanupPeer(peerId) {
    const peer = this.peers.get(peerId);
    if (peer) {
      if (peer.dc) peer.dc.close();
      if (peer.pc) peer.pc.close();
      this.peers.delete(peerId);
    }
  }

  getPeerCount() {
    return this.peers.size;
  }

  getConnectedPeers() {
    const connected = [];
    for (const [peerId, peer] of this.peers) {
      if (peer.connected) connected.push(peerId);
    }
    return connected;
  }
}

// Game-specific state serialization
const GameStateSerializers = {
  racer: {
    serialize(state) {
      // Redline GT: position, velocity, rotation, gear, nitro, lap, checkpoint
      return {
        type: 'racer',
        pos: state.position ? [state.position.x, state.position.y, state.position.z] : [0,0,0],
        vel: state.velocity ? [state.velocity.x, state.velocity.y, state.velocity.z] : [0,0,0],
        rot: state.rotation ? [state.rotation.x, state.rotation.y, state.rotation.z, state.rotation.w] : [0,0,0,1],
        gear: state.gear || 'D',
        nitro: state.nitro || 0,
        lap: state.lap || 0,
        cp: state.checkpoint || 0,
        t: Date.now()
      };
    },
    deserialize(data) {
      return data;
    }
  },

  arcade: {
    serialize(state) {
      // Arcade Tycoon: money, machines, upgrades, prestige
      return {
        type: 'arcade',
        money: state.money || 0,
        machines: state.machines || [],
        upgrades: state.upgrades || {},
        prestige: state.prestige || 0,
        t: Date.now()
      };
    },
    deserialize(data) {
      return data;
    }
  }
};

// Interpolation for smooth remote rendering
function interpolateState(prev, curr, alpha) {
  if (!prev) return curr;
  return {
    pos: [
      prev.pos[0] + (curr.pos[0] - prev.pos[0]) * alpha,
      prev.pos[1] + (curr.pos[1] - prev.pos[1]) * alpha,
      prev.pos[2] + (curr.pos[2] - prev.pos[2]) * alpha
    ],
    rot: [
      prev.rot[0] + (curr.rot[0] - prev.rot[0]) * alpha,
      prev.rot[1] + (curr.rot[1] - prev.rot[1]) * alpha,
      prev.rot[2] + (curr.rot[2] - prev.rot[2]) * alpha,
      prev.rot[3] + (curr.rot[3] - prev.rot[3]) * alpha
    ],
    vel: curr.vel,
    gear: curr.gear,
    nitro: curr.nitro,
    lap: curr.lap,
    cp: curr.cp
  };
}

// Export for module usage
if (typeof module !== 'undefined') {
  module.exports = { WebRTCMultiplayer, GameStateSerializers, interpolateState };
}