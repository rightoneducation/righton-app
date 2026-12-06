export type OcrProvider = 'mistral' | 'mathpix' | 'open-source';

export interface StaticContextPdfs{
    questionPDF: Buffer,
    answerPDF: Buffer
    rubricPDF?: Buffer,
    pedagogicalInformationPDF: Buffer

}

export interface StaticAssessmentContext {
    question: string;
    answerKey: string;
    rubric: string | undefined;
    pedagogicalInformation: string;
}
