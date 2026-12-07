export type OcrProvider = 'mistral' | 'mathpix' | 'open-source';

export interface StaticContextPdfs{
    questionPDF: Buffer,
    teacherAnswerKeyPDF: Buffer
    rubricPDF?: Buffer,
    pedagogicalInformationPDF: Buffer

}

export interface StaticAssessmentContext {
    questionText: string;
    teacherAnswerKeyText: string;
    rubricText: string | undefined;
    pedagogicalInformationText: string;
}
