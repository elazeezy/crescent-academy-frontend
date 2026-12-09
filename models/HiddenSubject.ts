import mongoose, { Schema, Document } from 'mongoose';

// Subjects that staff have removed from a specific section + class in the results
// grid. This lets built-in (canonical) subjects from lib/subjects.ts be taken off a
// class's grid — custom subjects are deleted outright, but canonical ones can only be
// "hidden" here, since they are not stored in the database. loadGrid() filters these out.
export interface IHiddenSubject extends Document {
  section: 'college' | 'science';
  className: string;
  name: string;
}

const HiddenSubjectSchema = new Schema<IHiddenSubject>(
  {
    section: { type: String, enum: ['college', 'science'], required: true, default: 'college' },
    className: { type: String, required: true },
    name: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);

// One hidden entry per subject name per class per section.
HiddenSubjectSchema.index({ section: 1, className: 1, name: 1 }, { unique: true });

export default mongoose.models.HiddenSubject ||
  mongoose.model<IHiddenSubject>('HiddenSubject', HiddenSubjectSchema);
