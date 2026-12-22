const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/user.model');

let io;
const onlineUsers = new Map(); // userId -> Set of socket IDs

const isId = (value) => typeof value === 'string' && mongoose.Types.ObjectId.isValid(value);
const isCallId = (value) => typeof value === 'string' && value.length > 0 && value.length <= 100;

const initializeSocket = (httpServer) => {
  io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL ? process.env.CLIENT_URL.split(',').map(v => v.trim()) : true,
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token || socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '');
      if (!token) return next(new Error('Authentication token required'));
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.id).select('_id fullName username profilePic');
      if (!user) return next(new Error('User not found'));
      socket.userId = String(user._id);
      // shown to the other person on an incoming call
      socket.user = { _id: String(user._id), fullName: user.fullName, username: user.username, profilePic: user.profilePic };
      next();
    } catch (error) { next(new Error('Invalid or expired socket token')); }
  });

  io.on('connection', (socket) => {
    const userId = socket.userId;
    socket.join(userId);
    if (!onlineUsers.has(userId)) onlineUsers.set(userId, new Set());
    onlineUsers.get(userId).add(socket.id);
    io.emit('getOnlineUsers', Array.from(onlineUsers.keys()));

    // ---------------------------------------------------------------
    // Voice / video call signaling (WebRTC).
    // The server only relays offer / answer / ICE messages between two
    // users - the audio and video itself flows directly peer-to-peer.
    // ---------------------------------------------------------------
    const callPeers = new Map(); // callId -> peer userId, for this socket

    socket.on('call:invite', ({ to, callId, callType, offer } = {}) => {
      if (!isId(to) || to === userId || !isCallId(callId) || !offer || !['audio', 'video'].includes(callType)) return;
      if (!onlineUsers.has(to)) return socket.emit('call:unavailable', { callId });
      callPeers.set(callId, to);
      io.to(to).emit('call:invite', { callId, callType, offer, from: userId, fromUser: socket.user });
    });

    socket.on('call:answer', ({ to, callId, answer } = {}) => {
      if (!isId(to) || !isCallId(callId) || !answer) return;
      callPeers.set(callId, to);
      io.to(to).emit('call:answer', { callId, answer, from: userId });
      // the user's other tabs/devices should stop ringing
      socket.to(userId).emit('call:handled', { callId });
    });

    socket.on('call:ice', ({ to, callId, candidate } = {}) => {
      if (!isId(to) || !isCallId(callId) || !candidate) return;
      io.to(to).emit('call:ice', { callId, candidate, from: userId });
    });

    socket.on('call:reject', ({ to, callId, reason } = {}) => {
      if (!isId(to) || !isCallId(callId)) return;
      const busy = reason === 'busy';
      io.to(to).emit('call:reject', { callId, reason: busy ? 'busy' : 'declined', from: userId });
      if (!busy) socket.to(userId).emit('call:handled', { callId });
    });

    socket.on('call:end', ({ to, callId } = {}) => {
      if (!isId(to) || !isCallId(callId)) return;
      callPeers.delete(callId);
      io.to(to).emit('call:end', { callId, from: userId });
    });

    socket.on('disconnect', () => {
      // tell the other side if this socket vanished in the middle of a call
      callPeers.forEach((peerId, callId) => io.to(peerId).emit('call:end', { callId, from: userId }));
      callPeers.clear();

      const sockets = onlineUsers.get(userId);
      if (sockets) {
        sockets.delete(socket.id);
        if (sockets.size === 0) onlineUsers.delete(userId);
      }
      io.emit('getOnlineUsers', Array.from(onlineUsers.keys()));
    });
  });
  return io;
};

const getIO = () => {
  if (!io) throw new Error('Socket.IO has not been initialized');
  return io;
};

const getReceiverSocketId = (receiverId) => onlineUsers.get(String(receiverId)) || new Set();
module.exports = { initializeSocket, getIO, getReceiverSocketId };
