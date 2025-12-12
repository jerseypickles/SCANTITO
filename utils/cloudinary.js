const cloudinary = require('cloudinary').v2;
const { CloudinaryStorage } = require('multer-storage-cloudinary');

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key:    process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const storage = new CloudinaryStorage({
  cloudinary,
  params: async (req, file) => {
    const resource_type = file.mimetype.startsWith('video/') ? 'video' : 'image';
    return {
      folder: 'tickets', // carpeta en tu dashboard Cloudinary
      resource_type,
      public_id: `${Date.now()}-${file.originalname.split('.')[0]}`
    };
  },
});

module.exports = {
  cloudinary,
  storage
};
