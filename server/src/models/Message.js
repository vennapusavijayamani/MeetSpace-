const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
  {
    meetingId: {
      type: String,
      required: true,
      index: true,
      lowercase: true,
      trim: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    senderName: {
      type: String,
      required: true,
      trim: true,
    },
    senderAvatarColor: {
      type: String,
      default: '#4f46e5',
    },
    text: {
      type: String,
      required: true,
      trim: true,
      maxlength: [2000, 'Message cannot exceed 2000 characters'],
    },
    type: {
      type: String,
      enum: ['chat', 'system'],
      default: 'chat',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Message', messageSchema);
