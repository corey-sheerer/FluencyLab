package users

import (
	"context"
	"errors"
	"fmt"
	"time"

	"cloud.google.com/go/firestore"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/auth"
)

const (
	usersCollection = "users"
	upsertTimeout   = 3 * time.Second
)

// FirestoreRepository stores user profiles in Cloud Firestore under users/{userId}.
type FirestoreRepository struct {
	client *firestore.Client
}

// NewFirestoreRepository returns a Firestore-backed users Repository.
func NewFirestoreRepository(client *firestore.Client) *FirestoreRepository {
	return &FirestoreRepository{client: client}
}

// UpsertFromIdentity atomically reads and creates or updates users/{userId} in a transaction.
func (r *FirestoreRepository) UpsertFromIdentity(ctx context.Context, input IdentityInput, now time.Time) (User, error) {
	if r == nil || r.client == nil {
		return User{}, errors.New("users.FirestoreRepository.UpsertFromIdentity: firestore client is nil")
	}
	if err := auth.ValidateUserID(input.UID); err != nil {
		return User{}, fmt.Errorf("users.FirestoreRepository.UpsertFromIdentity: %w: %w", ErrInvalidIdentity, err)
	}

	txCtx, cancel := context.WithTimeout(ctx, upsertTimeout)
	defer cancel()

	docRef := r.client.Collection(usersCollection).Doc(input.UID)

	var result User
	err := r.client.RunTransaction(txCtx, func(_ context.Context, tx *firestore.Transaction) error {
		doc, err := tx.Get(docRef)
		if err != nil {
			if status.Code(err) == codes.NotFound {
				created, _, upsertErr := applyIdentityUpsert(nil, input, now)
				if upsertErr != nil {
					return upsertErr
				}
				if setErr := tx.Set(docRef, created); setErr != nil {
					return setErr
				}
				result = created
				return nil
			}
			return err
		}

		var existing User
		if decodeErr := doc.DataTo(&existing); decodeErr != nil {
			return decodeErr
		}

		updated, changed, upsertErr := applyIdentityUpsert(&existing, input, now)
		if upsertErr != nil {
			return upsertErr
		}
		if changed {
			if setErr := tx.Set(docRef, updated); setErr != nil {
				return setErr
			}
		}
		result = updated
		return nil
	})
	if err != nil {
		return User{}, fmt.Errorf("users.FirestoreRepository.UpsertFromIdentity: %w", err)
	}
	return result, nil
}
