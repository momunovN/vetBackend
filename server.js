import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5001;

app.use(cors());
app.use(express.json());

// Подключение к MongoDB
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/vetclinic');

const db = mongoose.connection;
db.on('error', console.error.bind(console, 'Ошибка подключения MongoDB:'));
db.once('open', () => {
  console.log('✅ Подключено к MongoDB');
});

// Схемы MongoDB
const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['client', 'vet', 'admin'], default: 'client' },
  createdAt: { type: Date, default: Date.now }
});

const petSchema = new mongoose.Schema({
  name: { type: String, required: true },
  type: { type: String, required: true },
  breed: { type: String },
  age: { type: String },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  createdAt: { type: Date, default: Date.now }
});

const appointmentSchema = new mongoose.Schema({
  petId: { type: mongoose.Schema.Types.ObjectId, ref: 'Pet', required: true },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  vetId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  date: { type: String, required: true },
  time: { type: String, required: true },
  reason: { type: String, required: true },
  status: { 
    type: String, 
    enum: ['pending', 'confirmed', 'in_progress', 'completed', 'cancelled'], 
    default: 'pending' 
  },
  diagnosis: { type: String, default: '' },
  treatment: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now }
});

const User = mongoose.model('User', userSchema);
const Pet = mongoose.model('Pet', petSchema);
const Appointment = mongoose.model('Appointment', appointmentSchema);

// Создание тестовых пользователей при запуске
async function createTestUsers() {
  try {
    const existingAdmin = await User.findOne({ email: 'admin@vet.ru' });
    if (!existingAdmin) {
      const hashedPassword = await bcrypt.hash('123', 10);
      await User.create([
        { name: 'Админ', email: 'admin@vet.ru', password: hashedPassword, role: 'admin' },
        { name: 'Доктор Иванов', email: 'vet@vet.ru', password: hashedPassword, role: 'vet' },
        { name: 'Клиент Петров', email: 'client@vet.ru', password: hashedPassword, role: 'client' }
      ]);
      console.log('✅ Тестовые пользователи созданы');
    }
  } catch (error) {
    console.log('Тестовые пользователи уже существуют');
  }
}

// Auth routes
app.post('/api/register', async (req, res) => {
  try {
    const { name, email, password, role } = req.body;
    
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'Пользователь с таким email уже существует' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = new User({
      name,
      email,
      password: hashedPassword,
      role: role || 'client'
    });

    await user.save();
    
    res.json({ 
      success: true, 
      user: { 
        id: user._id, 
        name: user.name, 
        email: user.email, 
        role: user.role 
      } 
    });
  } catch (error) {
    console.error('Ошибка регистрации:', error);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    
    if (user && await bcrypt.compare(password, user.password)) {
      res.json({ 
        success: true, 
        user: { 
          id: user._id, 
          name: user.name, 
          email: user.email, 
          role: user.role 
        } 
      });
    } else {
      res.status(401).json({ success: false, message: 'Неверный email или пароль' });
    }
  } catch (error) {
    console.error('Ошибка входа:', error);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// Users routes
app.get('/api/users', async (req, res) => {
  try {
    const users = await User.find({}, { password: 0 });
    res.json(users);
  } catch (error) {
    console.error('Ошибка получения пользователей:', error);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

app.put('/api/users/:id/role', async (req, res) => {
  try {
    const { role } = req.body;
    const user = await User.findByIdAndUpdate(
      req.params.id, 
      { role }, 
      { new: true }
    ).select('-password');
    
    if (user) {
      res.json({ success: true, user });
    } else {
      res.status(404).json({ success: false, message: 'Пользователь не найден' });
    }
  } catch (error) {
    console.error('Ошибка изменения роли:', error);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// Pets routes
app.get('/api/pets', async (req, res) => {
  try {
    const pets = await Pet.find().populate('ownerId', 'name email');
    res.json(pets);
  } catch (error) {
    console.error('Ошибка получения питомцев:', error);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

app.get('/api/pets/user/:userId', async (req, res) => {
  try {
    const pets = await Pet.find({ ownerId: req.params.userId });
    res.json(pets);
  } catch (error) {
    console.error('Ошибка получения питомцев пользователя:', error);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

app.post('/api/pets', async (req, res) => {
  try {
    const pet = new Pet(req.body);
    await pet.save();
    
    const populatedPet = await Pet.findById(pet._id).populate('ownerId', 'name email');
    res.json({ success: true, pet: populatedPet });
  } catch (error) {
    console.error('Ошибка добавления питомца:', error);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// Appointments routes
app.get('/api/appointments', async (req, res) => {
  try {
    const appointments = await Appointment.find()
      .populate('petId', 'name type breed')
      .populate('ownerId', 'name email')
      .populate('vetId', 'name email');
    res.json(appointments);
  } catch (error) {
    console.error('Ошибка получения записей:', error);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

app.get('/api/appointments/vet/:vetId', async (req, res) => {
  try {
    const appointments = await Appointment.find({ vetId: req.params.vetId })
      .populate('petId', 'name type breed')
      .populate('ownerId', 'name email')
      .populate('vetId', 'name email');
    res.json(appointments);
  } catch (error) {
    console.error('Ошибка получения записей врача:', error);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

app.post('/api/appointments', async (req, res) => {
  try {
    const appointment = new Appointment(req.body);
    await appointment.save();
    
    const populatedAppointment = await Appointment.findById(appointment._id)
      .populate('petId', 'name type breed')
      .populate('ownerId', 'name email')
      .populate('vetId', 'name email');
      
    res.json({ success: true, appointment: populatedAppointment });
  } catch (error) {
    console.error('Ошибка создания записи:', error);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// Admin: подтверждение записи
app.put('/api/appointments/:id/confirm', async (req, res) => {
  try {
    const appointment = await Appointment.findByIdAndUpdate(
      req.params.id,
      { status: 'confirmed' },
      { new: true }
    )
    .populate('petId', 'name type breed')
    .populate('ownerId', 'name email')
    .populate('vetId', 'name email');
    
    if (appointment) {
      res.json({ success: true, appointment });
    } else {
      res.status(404).json({ success: false, message: 'Запись не найдена' });
    }
  } catch (error) {
    console.error('Ошибка подтверждения записи:', error);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// Vet: управление статусами записи
app.put('/api/appointments/:id/status', async (req, res) => {
  try {
    const { status, diagnosis, treatment } = req.body;
    const updateData = { status };
    
    if (diagnosis !== undefined) updateData.diagnosis = diagnosis;
    if (treatment !== undefined) updateData.treatment = treatment;
    
    const appointment = await Appointment.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true }
    )
    .populate('petId', 'name type breed')
    .populate('ownerId', 'name email')
    .populate('vetId', 'name email');
    
    if (appointment) {
      res.json({ success: true, appointment });
    } else {
      res.status(404).json({ success: false, message: 'Запись не найдена' });
    }
  } catch (error) {
    console.error('Ошибка обновления статуса:', error);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

// Vet: назначение врача на запись
app.put('/api/appointments/:id/assign-vet', async (req, res) => {
  try {
    const { vetId } = req.body;
    const appointment = await Appointment.findByIdAndUpdate(
      req.params.id,
      { vetId },
      { new: true }
    )
    .populate('petId', 'name type breed')
    .populate('ownerId', 'name email')
    .populate('vetId', 'name email');
    
    if (appointment) {
      res.json({ success: true, appointment });
    } else {
      res.status(404).json({ success: false, message: 'Запись не найдена' });
    }
  } catch (error) {
    console.error('Ошибка назначения врача:', error);
    res.status(500).json({ success: false, message: 'Ошибка сервера' });
  }
});

app.listen(PORT, async () => {
  console.log(`✅ Сервер запущен: http://localhost:${PORT}`);
  await createTestUsers();
  console.log(`📊 Тестовые пользователи:`);
  console.log(`   Админ: admin@vet.ru / 123`);
  console.log(`   Врач: vet@vet.ru / 123`);
  console.log(`   Клиент: client@vet.ru / 123`);
});