import mongoose, { Schema, Document } from 'mongoose';

// A set of signatures/stamp uploaded once for a whole class + term + session, so the
// class teacher's and principal's signatures no longer have to be uploaded on every
// single student's result. When uploaded, these are stamped onto every existing Result
// for the class, and newly-saved results pick them up automatically (see resultsGrid.ts).
export interface IClassSignature extends Document {
  section: 'college' | 'science';
  className: string;
  term: string;
  session: string;
  formMasterSignature?: string;
  principalSignature?: string;
  schoolStamp?: string;
}

const ClassSignatureSchema = new Schema<IClassSignature>(
  {
    section: { type: String, enum: ['college', 'science'], required: true, default: 'college' },
    className: { type: String, required: true },
    term: { type: String, required: true },
    session: { type: String, required: true },
    formMasterSignature: { type: String, default: '' },
    principalSignature: { type: String, default: '' },
    schoolStamp: { type: String, default: '' },
  },
  { timestamps: true },
);

// One signature set per class per term per session.
ClassSignatureSchema.index({ section: 1, className: 1, term: 1, session: 1 }, { unique: true });

export default mongoose.models.ClassSignature ||
  mongoose.model<IClassSignature>('ClassSignature', ClassSignatureSchema);
