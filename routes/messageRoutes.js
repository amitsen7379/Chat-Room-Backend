const express = require('express');
const router = express.Router();
const VerifyToken = require('../middleware/auth.middleware');
const { chatUpload } = require('../middleware/chatUpload');
const { GetMessages, SendMessage, GetConversations } = require('../controller/messageController');

router.use(VerifyToken);
router.get('/conversations', GetConversations);
router.get('/:userId', GetMessages);
// "file" is optional: plain JSON text messages still work, multipart/form-data adds an attachment
router.post('/:userId', chatUpload.single('file'), SendMessage);
module.exports = router;
