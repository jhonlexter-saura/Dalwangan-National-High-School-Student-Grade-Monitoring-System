const mongoose = require("mongoose");

const studentSchema = new mongoose.Schema(
  {
    // Links this student profile to their login account
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      unique: true,
      sparse: true,
    },

    studentId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    lrn: {
      type: String,
      default: "",
      trim: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
    },

    firstName: {
      type: String,
      default: "",
      trim: true,
    },

    middleName: {
      type: String,
      default: "",
      trim: true,
    },

    lastName: {
      type: String,
      default: "",
      trim: true,
    },

    nameExtension: {
      type: String,
      default: "",
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    gradeLevel: {
      type: Number,
      default: null,
    },

    section: {
      type: String,
      default: "",
      trim: true,
    },

    adviser: {
      type: String,
      default: "",
      trim: true,
    },

    schoolYear: {
      type: String,
      default: "",
      trim: true,
    },

    birthdate: {
      type: String,
      default: "",
      trim: true,
    },

    sex: {
      type: String,
      enum: ["", "Male", "Female"],
      default: "",
    },

    contactNumber: {
      type: String,
      default: "",
      trim: true,
    },

    address: {
      type: String,
      default: "",
      trim: true,
    },

    street: {
      type: String,
      default: "",
      trim: true,
    },

    barangay: {
      type: String,
      default: "",
      trim: true,
    },

    city: {
      type: String,
      default: "",
      trim: true,
    },

    guardianName: {
      type: String,
      default: "",
      trim: true,
    },

    guardianRelationship: {
      type: String,
      default: "",
      trim: true,
    },

    guardianContact: {
      type: String,
      default: "",
      trim: true,
    },

    photoUrl: {
      type: String,
      default: "",
      trim: true,
    },

    status: {
      type: String,
      enum: ["active", "inactive"],
      default: "active",
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("Student", studentSchema);
