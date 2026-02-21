const express = require('express');
const mongoose = require('mongoose');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const dotenv = require('dotenv');

dotenv.config();

const app = express();
const PORT = 3000;

app.set('view engine', 'ejs');
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static('public'));
app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: true
}));

mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('✅ MongoDB connected'))
  .catch(err => console.error(err));

const User = require('./models/User');
const Task = require('./models/Task');

// Middleware
const isLoggedIn = (req, res, next) => {
  if (req.session.userId) return next();
  res.redirect('/login');
};

// ====================== AUTH ======================
app.get('/register', (req, res) => res.render('register'));
app.post('/register', async (req, res) => {
  try {
    const { username, password, fullName, role = 'normal' } = req.body;
    const hashed = await bcrypt.hash(password, 10);
    await new User({ username, password: hashed, fullName, role }).save();
    res.redirect('/login');
  } catch (e) {
    res.send('Lỗi: Username đã tồn tại hoặc thiếu thông tin');
  }
});

app.get('/login', (req, res) => res.render('login'));
app.post('/login', async (req, res) => {
  const { username, password } = req.body;
  const user = await User.findOne({ username });
  if (user && await bcrypt.compare(password, user.password)) {
    req.session.userId = user._id;
    req.session.username = user.username;
    req.session.role = user.role;
    res.redirect('/todo');
  } else {
    res.send('Sai username/password');
  }
});

app.get('/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/login');
});

// ====================== TODO PAGE (Level 2 + 3) ======================
app.get('/todo', isLoggedIn, async (req, res) => {
  let tasks = await Task.find({ assignees: req.session.userId })
    .populate('assignees', 'fullName username')
    .populate('createdBy', 'fullName username')
    .lean();

  tasks.forEach(t => {
    t.completedByMe = t.completions.some(c => c.userId.toString() === req.session.userId.toString());
  });

  const total = tasks.length;
  const completedCount = tasks.filter(t => t.isCompleted).length;
  const progress = total ? Math.round((completedCount / total) * 100) : 0;

  let allUsers = [];
  if (req.session.role === 'admin') {
    allUsers = await User.find({}, 'username fullName _id').lean();
  }

  res.render('todo', {
    tasks,
    user: { username: req.session.username, role: req.session.role },
    allUsers,
    progress,
    currentUserId: req.session.userId.toString()
  });
});

// Create task
app.post('/tasks', isLoggedIn, async (req, res) => {
  let { title, assignees } = req.body;
  if (!Array.isArray(assignees)) assignees = assignees ? [assignees] : [];

  let assigneeIds = assignees.map(id => new mongoose.Types.ObjectId(id));

  // Normal user chỉ được tạo cho chính mình
  if (req.session.role !== 'admin') {
    assigneeIds = [new mongoose.Types.ObjectId(req.session.userId)];
  } else if (assigneeIds.length === 0) {
    assigneeIds = [new mongoose.Types.ObjectId(req.session.userId)];
  }

  const task = new Task({
    title,
    createdBy: req.session.userId,
    assignees: assigneeIds
  });
  await task.save();
  res.redirect('/todo');
});

// Complete task
app.post('/tasks/:id/complete', isLoggedIn, async (req, res) => {
  const task = await Task.findById(req.params.id);
  if (!task) return res.status(404).send('Không tìm thấy task');
  await task.markComplete(req.session.userId);
  res.redirect('/todo');
});

// Delete task
app.post('/tasks/:id/delete', isLoggedIn, async (req, res) => {
  const task = await Task.findById(req.params.id);
  if (!task) return res.status(404).send('Không tìm thấy');
  if (task.createdBy.toString() !== req.session.userId.toString() && req.session.role !== 'admin') {
    return res.status(403).send('Không có quyền xóa');
  }
  await Task.findByIdAndDelete(req.params.id);
  res.redirect('/todo');
});

// ====================== LEVEL 1 APIs ======================
app.get('/api/tasks', async (req, res) => {
  const tasks = await Task.find().populate('assignees', 'fullName').populate('createdBy', 'fullName');
  res.json(tasks);
});

app.get('/api/tasks/user/:username', async (req, res) => {
  const user = await User.findOne({ username: req.params.username });
  if (!user) return res.status(404).json({ error: 'User không tồn tại' });
  const tasks = await Task.find({ assignees: user._id })
    .populate('assignees', 'fullName username')
    .populate('createdBy', 'fullName');
  res.json(tasks);
});

app.get('/api/tasks/today', async (req, res) => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  const tasks = await Task.find({ createdAt: { $gte: start, $lt: end } })
    .populate('assignees', 'fullName')
    .populate('createdBy', 'fullName');
  res.json(tasks);
});

app.get('/api/tasks/unfinished', async (req, res) => {
  const tasks = await Task.find({ isCompleted: false })
    .populate('assignees', 'fullName')
    .populate('createdBy', 'fullName');
  res.json(tasks);
});

app.get('/api/tasks/nguyen', async (req, res) => {
  const users = await User.find({ fullName: { $regex: /^Nguyễn/i } });
  const ids = users.map(u => u._id);
  const tasks = await Task.find({ assignees: { $in: ids } })
    .populate('assignees', 'fullName username')
    .populate('createdBy', 'fullName');
  res.json(tasks);
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Server chạy tại http://localhost:${PORT}`);
  console.log('Đăng ký: http://localhost:3000/register');
});