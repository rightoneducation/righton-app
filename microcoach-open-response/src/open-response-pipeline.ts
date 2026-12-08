import 'dotenv/config';
import { createMistralClient } from './clients/mistral-client';
import { getInputFiles } from './preprocessing/load-input-file';
import { buildStaticAssessmentContext } from './preprocessing/buildStaticAssessmentContext';
import { warmAssessmentCache } from './individual-analysis/warm-assessment-cache';
import { analyzeStudentResponses } from './individual-analysis/analyze-student-response';


export const main = async (): Promise<void> => {
    const documentsDirectory = './test-documents/topic-1-linear-equations';

    console.log( 'Starting open-response pipeline' );
    console.log( 'Loading PDFs from:', documentsDirectory );

    const {
        questionPDF
        , teacherAnswerKeyPDF
        , studentResponsesPDF
        , rubricPDF
        , pedagogicalInformationPDF
    } = await getInputFiles( documentsDirectory );

    console.log( 'Input PDFs loaded' );
    const mistral = createMistralClient();
    console.log( 'Mistral client ready' );
    console.log( 'Building static assessment context' );

    const {
        questionText
        , teacherAnswerKeyText
        , rubricText
        , pedagogicalInformationText
    } = await buildStaticAssessmentContext( {
        questionPDF
        , teacherAnswerKeyPDF
        , rubricPDF
        , pedagogicalInformationPDF
    }, 'mistral', mistral );

    console.log( 'Static assessment context loaded' );

    console.log( {
        questionText
        , teacherAnswerKeyText
        , rubricText
        , pedagogicalInformationText
    } );

    const warmResult = await warmAssessmentCache( {
        questionPDF
        , questionText
        , teacherAnswerKeyPDF
        , teacherAnswerKeyText
        , rubricPDF
        , rubricText
        , pedagogicalInformationPDF
        , pedagogicalInformationText
    } );

    if ( warmResult.acknowledgement !== 'READY' ) {
        throw new Error( 'Assessment cache warm-up failed.' );
    }

    const studentsIndividualAnalysis
        = await analyzeStudentResponses( warmResult.sharedRequest, studentResponsesPDF, mistral );

    console.log( studentsIndividualAnalysis.individualStudentAnalyses );
    console.log( studentsIndividualAnalysis.failedPages );

// output schema and improve speed
};


main().catch( ( error: unknown ) => {
    console.error( 'Open-response pipeline failed:', error );
    process.exitCode = 1;
} );
