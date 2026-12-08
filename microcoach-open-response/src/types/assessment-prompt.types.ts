export interface AssessmentDocument {
    label: string;
    filename: string;
    pdf: Buffer | undefined;
    text: string | undefined;
}
