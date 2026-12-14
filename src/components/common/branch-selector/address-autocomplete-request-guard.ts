export type AddressDetailsRequestToken = {
  sequence: number;
  manualEditSequence: number;
  scope: string;
};

export class AddressAutocompleteRequestGuard {
  private predictionSequence = 0;
  private detailsSequence = 0;
  private manualEditSequence = 0;
  private scope = "default";

  setScope(scope: string) {
    if (scope === this.scope) return;
    this.scope = scope;
    this.invalidateAll();
  }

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
      scope: this.scope,
    };
  }

  isLatestDetails(token: AddressDetailsRequestToken) {
    return (
      token.sequence === this.detailsSequence &&
      token.manualEditSequence === this.manualEditSequence &&
      token.scope === this.scope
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
