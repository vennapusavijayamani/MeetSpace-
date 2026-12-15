const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const request = require('supertest');
const mongoose = require('mongoose');
const { Server } = require('socket.io');
const { io: Client } = require('socket.io-client');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_jwt_secret_key';

const app = require('../src/app');
const { registerSocketHandlers } = require('../src/socket/socketHandler');
const User = require('../src/models/User');
const Meeting = require('../src/models/Meeting');
const Message = require('../src/models/Message');
const { installInMemoryMongooseShim } = require('./inMemoryMongooseShim');

let server;
let baseUrl;
let ioServer;
let usingRealMongo = false;

test.before(async () => {
  const testUri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/meetspace_test';
  try {
    await mongoose.connect(testUri, { serverSelectionTimeoutMS: 1200 });
    usingRealMongo = true;
    console.log(`[Test] Using real MongoDB at ${testUri}`);
  } catch {
    usingRealMongo = false;
    installInMemoryMongooseShim({ User, Meeting, Message });
    console.log('[Test] Local MongoDB not running; using in-memory Mongoose shim for API & Socket.IO tests');
  }

  server = http.createServer(app);
  ioServer = new Server(server, {
    cors: { origin: '*', credentials: true },
  });
  app.set('io', ioServer);
  registerSocketHandlers(ioServer);

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (ioServer) await new Promise((resolve) => ioServer.close(resolve));
  if (server) await new Promise((resolve) => server.close(resolve));
  if (usingRealMongo && mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
});

test.beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Meeting.deleteMany({}),
    Message.deleteMany({}),
  ]);
});

function connectSocket(token) {
  return new Promise((resolve, reject) => {
    const socket = Client(baseUrl, {
      auth: { token },
      transports: ['websocket'],
      forceNew: true,
    });
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', reject);
  });
}

test('Health check responds with ok', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
});

test('Authentication lifecycle: register, validation, login, profile update, password change, logout', async () => {
  const badReg = await request(app).post('/api/auth/register').send({
    name: 'A',
    email: 'invalid-email',
    password: '123',
  });
  assert.equal(badReg.status, 400);

  const regRes = await request(app).post('/api/auth/register').send({
    name: 'Aarav Sharma',
    email: 'aarav@meetspace.test',
    password: 'password123',
    confirmPassword: 'password123',
    roleTitle: 'Host Lead',
  });
  assert.equal(regRes.status, 201);
  assert.ok(regRes.body.token);
  assert.equal(regRes.body.user.email, 'aarav@meetspace.test');

  const dupRes = await request(app).post('/api/auth/register').send({
    name: 'Aarav Duplicate',
    email: 'aarav@meetspace.test',
    password: 'password123',
  });
  assert.equal(dupRes.status, 409);

  const loginRes = await request(app).post('/api/auth/login').send({
    email: 'aarav@meetspace.test',
    password: 'password123',
  });
  assert.equal(loginRes.status, 200);
  const token = loginRes.body.token;

  const meRes = await request(app)
    .get('/api/auth/me')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(meRes.status, 200);
  assert.equal(meRes.body.user.name, 'Aarav Sharma');

  const updateRes = await request(app)
    .put('/api/users/profile')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'Aarav S.', bio: 'Full Stack Developer' });
  assert.equal(updateRes.status, 200);
  assert.equal(updateRes.body.user.name, 'Aarav S.');
  assert.equal(updateRes.body.user.bio, 'Full Stack Developer');

  const pwRes = await request(app)
    .put('/api/users/password')
    .set('Authorization', `Bearer ${token}`)
    .send({
      currentPassword: 'password123',
      newPassword: 'newpassword456',
      confirmNewPassword: 'newpassword456',
    });
  assert.equal(pwRes.status, 200);

  const reLogin = await request(app).post('/api/auth/login').send({
    email: 'aarav@meetspace.test',
    password: 'newpassword456',
  });
  assert.equal(reLogin.status, 200);

  const logoutRes = await request(app).post('/api/auth/logout');
  assert.equal(logoutRes.status, 200);
});

test('Meetings REST + Socket.IO real-time WebRTC signaling, chat, host controls, and history', async () => {
  const hostReg = await request(app).post('/api/auth/register').send({
    name: 'Host User',
    email: 'host@meetspace.test',
    password: 'password123',
  });
  const guestReg = await request(app).post('/api/auth/register').send({
    name: 'Guest User',
    email: 'guest@meetspace.test',
    password: 'password123',
  });

  const hostToken = hostReg.body.token;
  const guestToken = guestReg.body.token;

  // Create meeting with passcode
  const createRes = await request(app)
    .post('/api/meetings')
    .set('Authorization', `Bearer ${hostToken}`)
    .send({
      title: 'Capstone Viva Review',
      description: 'Final project demo',
      passcode: '4321',
    });

  assert.equal(createRes.status, 201);
  const { meetingId } = createRes.body.meeting;
  assert.match(meetingId, /^[a-z0-9]{3}-[a-z0-9]{4}-[a-z0-9]{3}$/);
  assert.ok(createRes.body.shareLink.endsWith(`/join/${meetingId}`));

  // Guest fails without passcode
  const badJoin = await request(app)
    .post(`/api/meetings/${meetingId}/join`)
    .set('Authorization', `Bearer ${guestToken}`)
    .send({ passcode: 'wrong' });
  assert.equal(badJoin.status, 403);
  assert.equal(badJoin.body.passcodeRequired, true);

  // Guest joins with correct passcode
  const goodJoin = await request(app)
    .post(`/api/meetings/${meetingId}/join`)
    .set('Authorization', `Bearer ${guestToken}`)
    .send({ passcode: '4321' });
  assert.equal(goodJoin.status, 200);

  // Connect both via Socket.IO
  const hostSocket = await connectSocket(hostToken);
  const guestSocket = await connectSocket(guestToken);

  const hostJoinAck = await new Promise((resolve) => {
    hostSocket.emit('join-room', { meetingId, audioEnabled: true, videoEnabled: true }, resolve);
  });
  assert.equal(hostJoinAck.ok, true);
  assert.equal(hostJoinAck.isHost, true);

  const userJoinedPromise = new Promise((resolve) => {
    hostSocket.once('user-joined', resolve);
  });

  const guestJoinAck = await new Promise((resolve) => {
    guestSocket.emit('join-room', { meetingId, audioEnabled: true, videoEnabled: false }, resolve);
  });
  assert.equal(guestJoinAck.ok, true);
  assert.equal(guestJoinAck.participants.length, 1);

  const joinedEvent = await userJoinedPromise;
  assert.equal(joinedEvent.participant.name, 'Guest User');

  // Test WebRTC offer relay
  const offerReceived = new Promise((resolve) => {
    hostSocket.once('webrtc-offer', resolve);
  });
  guestSocket.emit('webrtc-offer', {
    targetSocketId: hostSocket.id,
    offer: { type: 'offer', sdp: 'fake-sdp' },
  });
  const offerPayload = await offerReceived;
  assert.equal(offerPayload.fromSocketId, guestSocket.id);
  assert.equal(offerPayload.offer.sdp, 'fake-sdp');

  // Test real-time chat persisted
  const chatReceived = new Promise((resolve) => {
    guestSocket.once('new-chat-message', resolve);
  });
  const chatAck = await new Promise((resolve) => {
    hostSocket.emit('send-chat-message', { meetingId, text: 'Hello everyone!' }, resolve);
  });
  assert.equal(chatAck.ok, true);
  const chatMsg = await chatReceived;
  assert.equal(chatMsg.text, 'Hello everyone!');

  const msgsRes = await request(app)
    .get(`/api/meetings/${meetingId}/messages`)
    .set('Authorization', `Bearer ${guestToken}`);
  assert.equal(msgsRes.status, 200);
  assert.equal(msgsRes.body.messages.length, 1);

  // Host mute participant
  const forceMuted = new Promise((resolve) => {
    guestSocket.once('force-mute', resolve);
  });
  hostSocket.emit('host-mute-participant', {
    meetingId,
    targetSocketId: guestSocket.id,
  });
  await forceMuted;

  // Host end meeting for everyone
  const endedPromise = new Promise((resolve) => {
    guestSocket.once('meeting-ended', resolve);
  });
  const endAck = await new Promise((resolve) => {
    hostSocket.emit('host-end-meeting', { meetingId }, resolve);
  });
  assert.equal(endAck.ok, true);
  await endedPromise;

  // Verify meeting history
  const historyHost = await request(app)
    .get('/api/meetings/history?role=hosted&status=ended')
    .set('Authorization', `Bearer ${hostToken}`);
  assert.equal(historyHost.status, 200);
  assert.equal(historyHost.body.meetings.length, 1);
  assert.equal(historyHost.body.meetings[0].status, 'ended');
  assert.equal(historyHost.body.meetings[0].messageCount, 1);

  const historyGuest = await request(app)
    .get('/api/meetings/history?role=joined')
    .set('Authorization', `Bearer ${guestToken}`);
  assert.equal(historyGuest.status, 200);
  assert.equal(historyGuest.body.meetings.length, 1);

  hostSocket.disconnect();
  guestSocket.disconnect();
});
