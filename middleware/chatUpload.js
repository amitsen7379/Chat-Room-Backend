const path = require('path');
const multer = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const cloudinary = require('../config/cloudinary');

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB (Cloudinary free plan limit)

const ALLOWED_MIME = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
  'application/x-zip-compressed',
  'text/plain',
  'text/csv',
]);

const kindOf = (mime = '') => {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  return 'file';
};

// Cloudinary stores audio under the "video" resource type, everything else non-media as "raw"
const resourceTypeOf = (mime = '') => {
  const kind = kindOf(mime);
  if (kind === 'image') return 'image';
  if (kind === 'video' || kind === 'audio') return 'video';
  return 'raw';
};

// multer reads multipart filenames as latin1; repair UTF-8 names (e.g. "résumé.pdf")
const decodeName = (name = '') => {
  if (!/^[\u0000-\u00ff]*$/.test(name)) return name;
  const decoded = Buffer.from(name, 'latin1').toString('utf8');
  return decoded.includes('\uFFFD') ? name : decoded;
};

const storage = new CloudinaryStorage({
  cloudinary,
  params: async (req, file) => {
    const original = decodeName(file.originalname);
    const ext = path.extname(original).toLowerCase();
    const base = path.basename(original, ext).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'file';
    const resourceType = resourceTypeOf(file.mimetype);
    const uniqueId = `${Date.now()}-${base}`;
    return {
      folder: 'chat-attachments',
      resource_type: resourceType,
      // raw files keep their extension inside the public_id so the URL ends with .pdf/.docx etc.
      public_id: resourceType === 'raw' ? `${uniqueId}${ext}` : uniqueId,
    };
  },
});

const fileFilter = (req, file, cb) => {
  const mime = file.mimetype || '';
  const ok = /^(image|video|audio)\//.test(mime) || ALLOWED_MIME.has(mime);
  if (!ok) {
    const error = new Error('This file type is not supported');
    error.status = 400;
    return cb(error);
  }
  cb(null, true);
};

const chatUpload = multer({ storage, fileFilter, limits: { fileSize: MAX_FILE_SIZE, files: 1 } });

module.exports = { chatUpload, kindOf, decodeName };
