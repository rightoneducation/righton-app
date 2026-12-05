import { getInputFiles } from './preprocessing/load-input-file';
import { buildStaticAssessmentContext } from './preprocessing/buildStaticAssessmentContext';

export const main = async (): Promise<void> => {
    const {
        questionPDF
        , answerPDF
        , studentResponsesPDF
        , rubricPDF
        , pedagogicalInformationPDF
    } = await getInputFiles();

    const dataReturned = await buildStaticAssessmentContext( {
        questionPDF
        , answerPDF
        , studentResponsesPDF
        , rubricPDF
        , pedagogicalInformationPDF
    } );

};


main().catch( ( error: unknown ) => {
    console.error( 'Open-response pipeline failed:', error );
    process.exitCode = 1;
} );
