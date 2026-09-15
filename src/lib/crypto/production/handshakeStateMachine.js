/**
 * Pure Handshake State Machine (Phase 1.5B)
 * Extracts all cryptographic handshake logic from peer.js
 */
import {
  FIELD_ORDER_V3,
  serializeTranscript,
  computeTranscriptHash,
  computeTranscriptHashV3,
  generateHandshakeAuthTag,
  generateKeyConfirmTag,
  constantTimeEqual,
  deriveHandshakeAuthKey,
  deriveSessionRoot
} from './handshake.js';
import { hkdfExtract, hkdfExpand } from './keySchedule.js';
import { assertMeetsFloor, canonicalizeOfferedSuites, getSuite } from './suiteRegistry.js';
import { assertX25519Available } from './x25519.js';

export class HandshakeStateMachine {
  /**
   * @param {string} myPeerId
   * @param {string} roomAuthSecret
   * @param {boolean} isInitiator
   * @param {object} [opts]
   *   version?: 2|3            protocol version (default 2 = Phase 1.5B behaviour)
   *   suiteId?: string         selected suite (V3)
   *   policy?: object          ROOM_POLICIES entry (V3, for floor enforcement)
   *   identityKeyHash?: Uint8Array  SHA3-512 of our pinned identity pubkey, or null
   */
  constructor(myPeerId, roomAuthSecret, isInitiator, opts = {}) {
    this.myPeerId = myPeerId;
    this.roomAuthSecret = roomAuthSecret;
    this.isInitiator = isInitiator;
    this.state = 'START';
    this.transcriptFields = {};
    this.transcriptHash = null;
    this.sessionRoot = null;
    this.sharedSecret = null;
    this.remotePeerId = null;
    this.sessionId = null;
    this.roomAuthKey = null; // Will be derived lazily

    // ---- Protocol V3 negotiation context ----
    this.version = opts.version || 2;
    this.policy = opts.policy || null;
    this.suiteId = opts.suiteId || null;
    this.identityKeyHash = opts.identityKeyHash || null;
    this.remoteIdentityKeyHash = null;

    if (this.version >= 3) {
      if (!this.suiteId) throw new Error('V3 handshake requires a selected suiteId');
      if (!this.policy) throw new Error('V3 handshake requires a room policy (security floor)');
      // Correction #1: V3 REQUIRES X25519 and fails closed if it cannot load.
      assertX25519Available();
      // Fail closed immediately if our own selection violates our own floor.
      assertMeetsFloor(this.suiteId, this.policy);
      this.suite = getSuite(this.suiteId);
      this.offeredSuites = canonicalizeOfferedSuites(this.policy.offered);
      this.securityFloor = this.policy.floor;
    }
  }

  _isV3() {
    return this.version >= 3;
  }

  async _getAuthKey() {
    if (!this.roomAuthKey) {
      this.roomAuthKey = await deriveHandshakeAuthKey(this.roomAuthSecret, this.version);
    }
    return this.roomAuthKey;
  }

  /** Version-aware transcript hash: SHA3-512 for V3, SHA-512 for V2. */
  async _hashTranscript(transcriptBytes) {
    if (this._isV3()) return computeTranscriptHashV3(transcriptBytes);
    return await computeTranscriptHash(transcriptBytes);
  }

  /** Version-aware canonical transcript serialization. */
  _serializeTranscript() {
    return this._isV3()
      ? serializeTranscript(this.transcriptFields, FIELD_ORDER_V3)
      : serializeTranscript(this.transcriptFields);
  }

  _confirmLabel(role) {
    return (this._isV3() ? 'muvlk-v3/key-confirm/' : 'muvlk-v2/key-confirm/') + role;
  }

  _sessionRootOpts() {
    return this._isV3() ? { version: 3, suiteId: this.suiteId } : { version: 2 };
  }

  async startHello(roomId, myClassicalPk, myKyberPk) {
    if (!this.isInitiator) throw new Error('Only initiator can start HELLO');
    if (this.state !== 'START') throw new Error('Invalid state for startHello: must be in START state');

    this.myNonce = crypto.getRandomValues(new Uint8Array(32));

    if (this._isV3()) {
      this.transcriptFields = {
        ProtocolVersion: '3',
        SelectedSuiteID: this.suiteId,
        SecurityFloor: this.securityFloor,
        OfferedSuites: this.offeredSuites,
        RoomID: roomId,
        InitiatorPeerID: this.myPeerId,
        InitiatorNonce: this.myNonce,
        InitiatorClassicalKey: myClassicalPk,
        InitiatorPQKey: myKyberPk || new Uint8Array(0),
        InitiatorIdentityKeyHash: this.identityKeyHash || new Uint8Array(0)
      };

      this.state = 'AWAIT_WELCOME';

      return {
        type: 'handshake-hello',
        protocol: '3',
        selectedSuite: this.suiteId,
        securityFloor: this.securityFloor,
        offeredSuites: this.policy.offered,
        roomId,
        peerId: this.myPeerId,
        nonce: Array.from(this.myNonce),
        classicalKey: Array.from(myClassicalPk),
        pqKey: myKyberPk ? Array.from(myKyberPk) : null,
        identityKeyHash: this.identityKeyHash ? Array.from(this.identityKeyHash) : null
      };
    }

    this.transcriptFields = {
      ProtocolVersion: '2',
      SuiteID: 'X25519-MLKEM768-HMACSHA512',
      RoomID: roomId,
      InitiatorPeerID: this.myPeerId,
      InitiatorNonce: this.myNonce,
      InitiatorClassicalKey: myClassicalPk,
      InitiatorPQKey: myKyberPk || new Uint8Array(0)
    };

    this.state = 'AWAIT_WELCOME';

    return {
      type: 'handshake-hello',
      protocol: this.transcriptFields.ProtocolVersion,
      suite: this.transcriptFields.SuiteID,
      roomId: this.transcriptFields.RoomID,
      peerId: this.myPeerId,
      nonce: Array.from(this.myNonce),
      classicalKey: Array.from(myClassicalPk),
      pqKey: myKyberPk ? Array.from(myKyberPk) : null
    };
  }

  async processHello(payload, myClassicalPk, myKyberCiphertext, sharedSecret) {
    if (this.isInitiator) throw new Error('Initiator cannot process HELLO');
    if (this.state !== 'START') throw new Error('Invalid state for HELLO');

    this.remotePeerId = payload.peerId;
    this.sessionId = [this.myPeerId, this.remotePeerId].sort().join('_');
    this.myNonce = crypto.getRandomValues(new Uint8Array(32));

    if (this._isV3()) {
      // ---- Authenticated suite negotiation checks (correction #6) ----
      if (String(payload.protocol) !== '3') {
        throw new Error(`Protocol downgrade rejected: peer proposed version ${payload.protocol}, V3 required.`);
      }
      // The peer's selected suite must meet OUR floor. Never silently downgrade.
      assertMeetsFloor(payload.selectedSuite, this.policy);
      // We must actually support what they selected.
      if (!this.policy.offered.includes(payload.selectedSuite)) {
        throw new Error(`Suite negotiation failed: peer selected ${payload.selectedSuite}, which we do not offer.`);
      }
      // Their advertised floor must not be below ours either.
      assertMeetsFloor(payload.securityFloor, this.policy);

      // Lock in the negotiated suite for our own key derivation.
      this.suiteId = payload.selectedSuite;
      this.suite = getSuite(this.suiteId);

      // Bind the peer's *claimed* offered list verbatim into the transcript. If a
      // MITM edited it, the initiator's own canonical list will differ and the
      // transcript hash will not match -> authentication fails.
      const offeredCanonical = canonicalizeOfferedSuites(payload.offeredSuites || []);
      this.offeredSuites = offeredCanonical;
      this.securityFloor = payload.securityFloor;
      this.remoteIdentityKeyHash = payload.identityKeyHash ? new Uint8Array(payload.identityKeyHash) : null;

      this.transcriptFields = {
        ProtocolVersion: '3',
        SelectedSuiteID: this.suiteId,
        SecurityFloor: this.securityFloor,
        OfferedSuites: offeredCanonical,
        RoomID: payload.roomId,
        SessionID: this.sessionId,
        InitiatorPeerID: payload.peerId,
        ResponderPeerID: this.myPeerId,
        InitiatorNonce: new Uint8Array(payload.nonce),
        ResponderNonce: this.myNonce,
        InitiatorClassicalKey: new Uint8Array(payload.classicalKey),
        ResponderClassicalKey: myClassicalPk,
        InitiatorPQKey: payload.pqKey ? new Uint8Array(payload.pqKey) : new Uint8Array(0),
        ResponderPQCiphertext: myKyberCiphertext || new Uint8Array(0),
        InitiatorIdentityKeyHash: this.remoteIdentityKeyHash || new Uint8Array(0),
        ResponderIdentityKeyHash: this.identityKeyHash || new Uint8Array(0)
      };
    } else {
      this.transcriptFields = {
        ProtocolVersion: payload.protocol,
        SuiteID: payload.suite,
        RoomID: payload.roomId,
        SessionID: this.sessionId,
        InitiatorPeerID: payload.peerId,
        ResponderPeerID: this.myPeerId,
        InitiatorNonce: new Uint8Array(payload.nonce),
        ResponderNonce: this.myNonce,
        InitiatorClassicalKey: new Uint8Array(payload.classicalKey),
        ResponderClassicalKey: myClassicalPk,
        InitiatorPQKey: payload.pqKey ? new Uint8Array(payload.pqKey) : new Uint8Array(0),
        ResponderPQCiphertext: myKyberCiphertext || new Uint8Array(0)
      };
    }

    const transcriptBytes = this._serializeTranscript();
    this.transcriptHash = await this._hashTranscript(transcriptBytes);

    const authKey = await this._getAuthKey();
    const responderAuthTag = await generateHandshakeAuthTag(authKey, this.transcriptHash, 'RESPONDER');

    this.sharedSecret = sharedSecret; // IKM
    this.state = 'AWAIT_CONFIRM';

    const welcome = {
      type: 'handshake-welcome',
      peerId: this.myPeerId,
      nonce: Array.from(this.myNonce),
      classicalKey: Array.from(myClassicalPk),
      pqCiphertext: myKyberCiphertext ? Array.from(myKyberCiphertext) : null,
      authTag: Array.from(responderAuthTag)
    };

    if (this._isV3()) {
      welcome.selectedSuite = this.suiteId;
      welcome.identityKeyHash = this.identityKeyHash ? Array.from(this.identityKeyHash) : null;
    }

    return welcome;
  }

  async processWelcome(payload, sharedSecret) {
    if (!this.isInitiator) throw new Error('Responder cannot process WELCOME');
    if (this.state !== 'AWAIT_WELCOME') throw new Error('Invalid state for WELCOME');

    this.remotePeerId = payload.peerId;
    this.sessionId = [this.myPeerId, this.remotePeerId].sort().join('_');

    if (this._isV3()) {
      // The responder must not have altered the selected suite (correction #6).
      if (payload.selectedSuite && payload.selectedSuite !== this.suiteId) {
        throw new Error(
          `Suite mismatch rejected: we selected ${this.suiteId}, responder answered ${payload.selectedSuite}.`
        );
      }
      assertMeetsFloor(this.suiteId, this.policy);
      this.remoteIdentityKeyHash = payload.identityKeyHash ? new Uint8Array(payload.identityKeyHash) : null;
      this.transcriptFields.ResponderIdentityKeyHash = this.remoteIdentityKeyHash || new Uint8Array(0);
    }

    this.transcriptFields.SessionID = this.sessionId;
    this.transcriptFields.ResponderPeerID = payload.peerId;
    this.transcriptFields.ResponderNonce = new Uint8Array(payload.nonce);
    this.transcriptFields.ResponderClassicalKey = new Uint8Array(payload.classicalKey);
    this.transcriptFields.ResponderPQCiphertext = payload.pqCiphertext ? new Uint8Array(payload.pqCiphertext) : new Uint8Array(0);

    const transcriptBytes = this._serializeTranscript();
    this.transcriptHash = await this._hashTranscript(transcriptBytes);

    const authKey = await this._getAuthKey();
    const expectedAuthTag = await generateHandshakeAuthTag(authKey, this.transcriptHash, 'RESPONDER');
    const providedAuthTag = new Uint8Array(payload.authTag);

    if (!constantTimeEqual(expectedAuthTag, providedAuthTag)) {
      throw new Error('Handshake Authentication Failed: Invalid Responder Auth Tag (Wrong Secret or MITM)');
    }

    // PRK = HKDF-Extract(protocolSalt, IKM)
    // protocolSalt = 64 bytes of 0
    const protocolSalt = new Uint8Array(64);
    const prk = await hkdfExtract(protocolSalt, sharedSecret);
    this.sessionRoot = await deriveSessionRoot(prk, this.transcriptHash, this.sessionId, this._sessionRootOpts());

    const initiatorAuthTag = await generateHandshakeAuthTag(authKey, this.transcriptHash, 'INITIATOR');

    const confirmKey = await hkdfExpand(this.sessionRoot, this._confirmLabel('initiator'), 64);
    const confirmTag = await generateKeyConfirmTag(confirmKey, this.transcriptHash, this.sessionId, 'INITIATOR');

    this.state = 'AWAIT_CONFIRM_ACK';

    return {
      type: 'handshake-confirm',
      authTag: Array.from(initiatorAuthTag),
      confirmTag: Array.from(confirmTag)
    };
  }

  async processConfirm(payload) {
    if (this.isInitiator) throw new Error('Initiator cannot process CONFIRM');
    if (this.state !== 'AWAIT_CONFIRM') throw new Error('Invalid state for CONFIRM');

    const authKey = await this._getAuthKey();
    const expectedAuthTag = await generateHandshakeAuthTag(authKey, this.transcriptHash, 'INITIATOR');
    const providedAuthTag = new Uint8Array(payload.authTag);

    if (!constantTimeEqual(expectedAuthTag, providedAuthTag)) {
      throw new Error('Handshake Authentication Failed: Invalid Initiator Auth Tag (Wrong Secret or MITM)');
    }

    const protocolSalt = new Uint8Array(64);
    const prk = await hkdfExtract(protocolSalt, this.sharedSecret);
    this.sessionRoot = await deriveSessionRoot(prk, this.transcriptHash, this.sessionId, this._sessionRootOpts());

    const confirmKey = await hkdfExpand(this.sessionRoot, this._confirmLabel('initiator'), 64);
    const expectedConfirmTag = await generateKeyConfirmTag(confirmKey, this.transcriptHash, this.sessionId, 'INITIATOR');
    const providedConfirmTag = new Uint8Array(payload.confirmTag);

    if (!constantTimeEqual(expectedConfirmTag, providedConfirmTag)) {
      throw new Error('Explicit Key Confirmation Failed (Transcript mismatch or MITM)');
    }

    this.state = 'ESTABLISHED';

    // Generate Responder Confirm Tag
    const respConfirmKey = await hkdfExpand(this.sessionRoot, this._confirmLabel('responder'), 64);
    const respConfirmTag = await generateKeyConfirmTag(respConfirmKey, this.transcriptHash, this.sessionId, 'RESPONDER');

    return {
      type: 'handshake-confirm-ack',
      confirmTag: Array.from(respConfirmTag)
    };
  }

  async processConfirmAck(payload) {
    if (!this.isInitiator) throw new Error('Responder cannot process CONFIRM_ACK');
    if (this.state !== 'AWAIT_CONFIRM_ACK') throw new Error('Invalid state for CONFIRM_ACK');

    const respConfirmKey = await hkdfExpand(this.sessionRoot, this._confirmLabel('responder'), 64);
    const expectedConfirmTag = await generateKeyConfirmTag(respConfirmKey, this.transcriptHash, this.sessionId, 'RESPONDER');
    const providedConfirmTag = new Uint8Array(payload.confirmTag);

    if (!constantTimeEqual(expectedConfirmTag, providedConfirmTag)) {
      throw new Error('Responder Explicit Key Confirmation Failed');
    }

    this.state = 'ESTABLISHED';
    return true;
  }
}
