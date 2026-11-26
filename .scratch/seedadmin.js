process.env.DATABASE_PATH = './data/alaya.db';
process.env.AUTH_SECRET = 'dev-preview-secret-0123456789abcdef0123456789abcdef';
process.env.ADMIN_SEED_PASSWORD = 'AdminSandbox!2026';
const Database = require('better-sqlite3');
const jwt = require('jsonwebtoken');
const db = new Database('./data/alaya.db');
if (db.prepare('select count(*) c from users').get().c === 0) {
  const roles = db.prepare('select id,name from roles').all();
  console.log('roles:', roles.map(r => r.name).join(','));
  const superRole = roles.find(r => r.name === 'super_admin') || roles[0];
  const bcrypt = require('bcryptjs');
  db.prepare(`insert into users (id,email,username,password_hash,first_name,last_name,role_id,is_active,created_at,updated_at)
    values (?,?,?,?,?,?,?,1,datetime('now'),datetime('now'))`)
    .run('u-sandbox-admin','alayainsider@gmail.com','admin',bcrypt.hashSync('AdminSandbox!2026',10),'Alaya','Insider',superRole.id);
  console.log('seeded admin user');
}
const u = db.prepare("select u.*, r.name role_name from users u join roles r on u.role_id=r.id").get();
console.log('login:', u.email, '/ AdminSandbox!2026');
console.log('TOKEN=' + jwt.sign({ id: u.id, email: u.email, role: u.role_name }, process.env.AUTH_SECRET, { expiresIn: '2d' }));
