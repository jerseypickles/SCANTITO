const mongoose = require('mongoose');

const DayHoursSchema = new mongoose.Schema({
  day: {
    type: String,
    enum: [
      'monday',
      'tuesday',
      'wednesday',
      'thursday',
      'friday',
      'saturday',
      'sunday'
    ],
    required: true
  },
  open: { type: String, default: '' },   // ejemplo: "09:00"
  close: { type: String, default: '' },  // ejemplo: "18:00"
  closed: { type: Boolean, default: false }
}, { _id: false });

const StoreSchema = new mongoose.Schema({
  name: { type: String, required: true },
  type: {
    type: String,
    enum: ['store', 'farmers_market', 'street_fair'],
    default: 'store'
  },
  address: { type: String, required: true },
  city: String,
  state: String,
  postal_code: String,
  country: { type: String, default: 'US' },
  phone: String,
  email: String,
  website: String,
  logo_url: String,

  // Horarios detallados
  hours_schedule: {
    type: [DayHoursSchema],
    default: [
      { day: 'monday', open: '', close: '', closed: false },
      { day: 'tuesday', open: '', close: '', closed: false },
      { day: 'wednesday', open: '', close: '', closed: false },
      { day: 'thursday', open: '', close: '', closed: false },
      { day: 'friday', open: '', close: '', closed: false },
      { day: 'saturday', open: '', close: '', closed: true },
      { day: 'sunday', open: '', close: '', closed: true }
    ]
  },

  location: {
    type: {
      type: String,
      enum: ['Point'],
      default: 'Point'
    },
    coordinates: {
      type: [Number], // [lng, lat]
      required: true
    }
  },

  tags: [String],
  is_active: { type: Boolean, default: true }
}, { timestamps: true });

StoreSchema.virtual('lat').get(function () {
  return this.location?.coordinates?.[1];
});
StoreSchema.virtual('lng').get(function () {
  return this.location?.coordinates?.[0];
});
StoreSchema.set('toJSON', { virtuals: true });
StoreSchema.index({ location: '2dsphere' });

module.exports = mongoose.model('Store', StoreSchema);

