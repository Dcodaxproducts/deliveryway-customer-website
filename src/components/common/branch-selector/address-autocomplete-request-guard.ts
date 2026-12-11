export type AddressDetailsRequestToken = {
  sequence: number;
  manualEditSequence: number;
};

export class AddressAutocompleteRequestGuard {
  private predictionSequence = 0;
  private detailsSequence = 0;
  private manualEditSequence = 0;

  beginPredictions() {
    this.predictionSequence += 1;
    return this.predictionSequence;
  }

  isLatestPredictions(sequence: number) {
    return sequence === this.predictionSequence;
  }

  invalidatePredictions() {
    this.predictionSequence += 1;
  }

  beginDetails(): AddressDetailsRequestToken {
    this.detailsSequence += 1;
    return {
      sequence: this.detailsSequence,
      manualEditSequence: this.manualEditSequence,
    };
  }

  isLatestDetails(token: AddressDetailsRequestToken) {
    return (
      token.sequence === this.detailsSequence &&
      token.manualEditSequence === this.manualEditSequence
    );
  }

  recordManualEdit() {
    this.manualEditSequence += 1;
    this.detailsSequence += 1;
  }

  invalidateDetails() {
    this.detailsSequence += 1;
  }

  invalidateAll() {
    this.invalidatePredictions();
    this.invalidateDetails();
  }
}
