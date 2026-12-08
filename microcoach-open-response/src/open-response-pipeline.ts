import 'dotenv/config';
import { getInputFiles } from './preprocessing/load-input-file';
import { buildStaticAssessmentContext } from './preprocessing/buildStaticAssessmentContext';
import { warmAssessmentCache } from './individual-analysis/warm-assessment-cache';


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
    }, 'mistral' );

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


};


main().catch( ( error: unknown ) => {
    console.error( 'Open-response pipeline failed:', error );
    process.exitCode = 1;
} );
