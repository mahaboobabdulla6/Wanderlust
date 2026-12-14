const cloudinary = require("cloudinary").v2;

cloudinary.config({
  cloud_name: process.env.CLOUD_NAME,
  api_key: process.env.CLOUD_API_KEY,
  api_secret: process.env.CLOUD_API_SECRET,
  secure: true,
});

const storage = {
  _handleFile(req, file, cb) {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: "wanderlust_DEV",
        resource_type: "image",
        allowed_formats: ["png", "jpg", "jpeg"],
      },
      (error, result) => {
        if (error) {
          return cb(error);
        }

        cb(null, {
          path: result.secure_url,
          filename: result.public_id,
          size: result.bytes,
        });
      }
    );

    file.stream.on("error", (error) => {
      uploadStream.destroy(error);
    });

    file.stream.pipe(uploadStream);
  },

  _removeFile(req, file, cb) {
    cloudinary.uploader.destroy(
      file.filename,
      (error) => cb(error)
    );
  },
};

module.exports = {
  cloudinary,
  storage,
};
