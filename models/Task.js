const mongoose = require('mongoose');

const taskSchema = new mongoose.Schema({
  title: { type: String, required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  assignees: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  completions: [{
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    completedAt: { type: Date, default: Date.now }
  }],
  isCompleted: { type: Boolean, default: false },
  completedAt: { type: Date },
  createdAt: { type: Date, default: Date.now }
});

// Method đánh dấu hoàn thành cho 1 user
taskSchema.methods.markComplete = async function (userId) {
  const isAssignee = this.assignees.some(a => a.toString() === userId.toString());
  if (!isAssignee) throw new Error('Không phải người được giao task');

  const alreadyDone = this.completions.some(c => c.userId.toString() === userId.toString());
  if (!alreadyDone) {
    this.completions.push({ userId });
    if (this.completions.length === this.assignees.length) {
      this.isCompleted = true;
      this.completedAt = new Date();
    }
    await this.save();
  }
  return this;
};

module.exports = mongoose.model('Task', taskSchema);