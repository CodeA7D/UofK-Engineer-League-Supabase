const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const db = require('../database/db');
const requireAdmin = require('../middleware/auth');
const router = express.Router();

function passwordMatches(value, expected) {
    const valueHash = crypto.createHash('sha256').update(value).digest();
    const expectedHash = crypto.createHash('sha256').update(expected).digest();
    return crypto.timingSafeEqual(valueHash, expectedHash);
}

router.post('/login', async (req, res, next) => {
    try {
        const { username, password } = req.body;
        if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
            return res.status(400).json({ error: 'Username and password are required' });
        }

        const normalizedUsername = username.trim().toLowerCase();
        const environmentPassword = process.env.ADMIN_PASSWORD;

        if (environmentPassword) {
            if (normalizedUsername !== 'admin' || !passwordMatches(password, environmentPassword)) {
                return res.status(401).json({ error: 'Invalid username or password' });
            }
            req.session.adminId = -1;
            req.session.username = 'admin';
            return res.json({ name: 'League Administrator', username: 'admin' });
        }

        const admin = await db.get('SELECT * FROM admins WHERE username = ?', [normalizedUsername]);
        if (!admin || !(await bcrypt.compare(password, admin.password_hash))) return res.status(401).json({ error: 'Invalid username or password' });
        req.session.adminId = admin.id;
        req.session.username = admin.username;
        res.json({ name: admin.name, username: admin.username });
    } catch (e) { next(e); }
});
router.post('/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));
router.get('/me', requireAdmin, (req, res) => res.json({ id: req.session.adminId, username: req.session.username }));

module.exports = router;
