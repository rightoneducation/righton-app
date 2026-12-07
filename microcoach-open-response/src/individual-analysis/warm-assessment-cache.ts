import { AssessmentCacheInput } from './warm-assessment-cache.types';
import { INDIVIDUAL_ANALYSIS_SYSTEM_INSTRUCTIONS } from './system-instructions';

export const warmAssessmentCache = async ( context: AssessmentCacheInput ): Promise<void> => {

    context.questionPDF;
    context.questionText;
    context.teacherAnswerKeyPDF;
    context.teacherAnswerKeyText;
    context.rubricPDF;
    context.rubricText;
    context.pedagogicalInformationPDF;
    context.pedagogicalInformationText;


};
