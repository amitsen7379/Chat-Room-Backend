const mongoose = require('mongoose');

const attachmentSchema = new mongoose.Schema({
  url: { type: String, required: true },
  publicId: { type: String, default: '' },
  name: { type: String, default: 'file', maxlength: 255 },
  mimeType: { type: String, default: '' },
  size: { type: Number, default: 0 },
  kind: { type: String, enum: ['image', 'video', 'audio', 'file'], default: 'file' },
}, { _id: false });

const messageSchema = new mongoose.Schema({
  senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  receiverId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  // Text is optional now: a message can be just an attachment.
  message: { type: String, trim: true, maxlength: 5000, default: '' },
  attachment: { type: attachmentSchema, default: undefined },
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true, index: true },
  readAt: { type: Date, default: null },
}, { timestamps: true });

// A message needs text or an attachment (sync hook: works with every Mongoose version)
messageSchema.pre('validate', function () {
  if (!this.message && !this.attachment?.url) {
    this.invalidate('message', 'Message text or an attachment is required');
  }
});

module.exports = mongoose.model('Message', messageSchema);
