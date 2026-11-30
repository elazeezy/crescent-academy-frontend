import mongoose, { Schema, Document } from 'mongoose';

// Extra subjects added by staff for a specific section + class, on top of the
// built-in canonical lists in lib/subjects.ts. These "circulate" to every student
// in that class: the results grid shows a column for them for all students.
export interface ICustomSubject extends Document {
  section: 'college' | 'science';
  className: string;
  name: string;
}

const CustomSubjectSchema = new Schema<ICustomSubject>(
  {
    section: { type: String, enum: ['college', 'science'], required: true, default: 'college' },
    className: { type: String, required: true },
    name: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);

// One subject name per class per section.
CustomSubjectSchema.index({ section: 1, className: 1, name: 1 }, { unique: true });

export default mongoose.models.CustomSubject ||
  mongoose.model<ICustomSubject>('CustomSubject', CustomSubjectSchema);
