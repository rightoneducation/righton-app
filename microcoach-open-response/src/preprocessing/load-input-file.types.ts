export interface InputFiles {
    questionPDF: Buffer,
    teacherAnswerKeyPDF: Buffer
    studentResponsesPDF: Buffer,
    rubricPDF?: Buffer,

    /*
     * peadologicalInformationPDF might
     * not need to be in a file but
     * rather can be entered by teachers
     */
    pedagogicalInformationPDF: Buffer

}
