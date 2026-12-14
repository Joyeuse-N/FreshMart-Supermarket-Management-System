
pipeline {
    agent any

    environment {
        IMAGE = 'ghcr.io/joyeuse-n/freshmart-supermarket-management-system'
        RELEASE_TAG = "${BUILD_NUMBER}"
        DB_PASSWORD = 'freshmart-ci-only'
    }

    stages {

        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Install and Unit Test') {
            steps {
                sh '''
                    npm ci
                    npm run check
                    npm test
                '''
            }
        }

        stage('Integration Test') {
            steps {
                script {
                    def projectSlug = env.BUILD_TAG
                        .toLowerCase()
                        .replaceAll('[^a-z0-9_-]', '-')

                    env.COMPOSE_PROJECT_NAME =
                        "freshmart-ci-${projectSlug}"

                    env.DB_FORWARD_PORT =
                        "${20000 + (env.BUILD_NUMBER.toInteger() % 20000)}"
                }

                sh '''
                    set -e

                    echo "===== CHECK DATABASE INITIALIZATION FILE ====="

                    test -f db/init.sql

                    echo "===== START TEMPORARY POSTGRESQL DATABASE ====="

                    docker compose \
                        -p "$COMPOSE_PROJECT_NAME" \
                        up -d --wait db
                '''

                script {
                    env.JENKINS_CONTAINER_ID = sh(
                        script: 'hostname',
                        returnStdout: true
                    ).trim()
                }

                sh '''
                    set -e

                    echo "===== CONNECT JENKINS TO TEST NETWORK ====="

                    DB_NETWORK="${COMPOSE_PROJECT_NAME}_default"

                    docker network connect \
                        "$DB_NETWORK" \
                        "$JENKINS_CONTAINER_ID" || true

                    echo "===== CHECK POSTGRESQL TABLES ====="

                    docker compose \
                        -p "$COMPOSE_PROJECT_NAME" \
                        exec -T db sh -c '
                            echo "DATABASE=$POSTGRES_DB"
                            echo "USER=$POSTGRES_USER"

                            psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "
                                SELECT current_database(), current_schema();

                                SELECT tablename
                                FROM pg_tables
                                WHERE schemaname = current_schema()
                                ORDER BY tablename;
                            "
                        '
                '''

                withEnv([
                    'TEST_DB_HOST=db',
                    'TEST_DB_PORT=5432'
                ]) {
                    sh '''
                        echo "===== RUN INTEGRATION TESTS ====="
                        npm run test:integration
                    '''
                }
            }

            post {
                always {
                    sh '''
                        echo "===== DATABASE CONTAINER STATUS ====="

                        docker compose \
                            -p "$COMPOSE_PROJECT_NAME" \
                            ps -a || true

                        echo "===== POSTGRESQL DATABASE LOGS ====="

                        docker compose \
                            -p "$COMPOSE_PROJECT_NAME" \
                            logs db || true

                        echo "===== DISCONNECT JENKINS FROM TEST NETWORK ====="

                        DB_NETWORK="${COMPOSE_PROJECT_NAME}_default"

                        docker network disconnect \
                            "$DB_NETWORK" \
                            "$JENKINS_CONTAINER_ID" || true

                        echo "===== CLEANING UP TEST CONTAINERS AND VOLUMES ====="

                        docker compose \
                            -p "$COMPOSE_PROJECT_NAME" \
                            down -v || true
                    '''
                }
            }
        }

        stage('SAST') {
            steps {
                sh '''
                    WORKSPACE_RELATIVE="${WORKSPACE#/var/jenkins_home}"

                    docker run --rm \
                        -v jenkins_home:/jenkins_home:ro \
                        semgrep/semgrep \
                        semgrep scan \
                        --config p/javascript \
                        --error \
                        --no-git-ignore \
                        "/jenkins_home${WORKSPACE_RELATIVE}/src" \
                        "/jenkins_home${WORKSPACE_RELATIVE}/public" \
                        "/jenkins_home${WORKSPACE_RELATIVE}/tests"
                '''
            }
        }

        stage('Build and Publish Image') {
            when {
                branch 'main'
            }

            steps {
                withCredentials([
                    usernamePassword(
                        credentialsId: 'ghcr-credentials',
                        usernameVariable: 'REGISTRY_USER',
                        passwordVariable: 'REGISTRY_TOKEN'
                    )
                ]) {
                    sh '''
                        set -e

                        echo "===== LOGIN TO GITHUB CONTAINER REGISTRY ====="

                        echo "$REGISTRY_TOKEN" | docker login ghcr.io \
                            -u "$REGISTRY_USER" \
                            --password-stdin

                        echo "===== BUILD DOCKER IMAGE ====="

                        docker build \
                            -t "$IMAGE:$RELEASE_TAG" \
                            -t "$IMAGE:latest" .

                        echo "===== PUSH VERSIONED IMAGE ====="

                        docker push "$IMAGE:$RELEASE_TAG"

                        echo "===== PUSH LATEST IMAGE ====="

                        docker push "$IMAGE:latest"
                    '''
                }
            }
        }

        stage('Deploy to Kubernetes') {
            when {
                branch 'main'
            }

            steps {
                withCredentials([
                    file(
                        credentialsId: 'minikube-kubeconfig',
                        variable: 'KUBECONFIG_FILE'
                    )
                ]) {
                    sh '''
                        set -e

                        export KUBECONFIG="$KUBECONFIG_FILE"

                        echo "===== DEPLOY FRESHMART USING HELM ====="

                        helm upgrade --install freshmart ./helm/freshmart \
                            --namespace freshmart \
                            --create-namespace \
                            --set image.repository="$IMAGE" \
                            --set image.tag="$RELEASE_TAG" \
                            --set database.existingSecret=freshmart-db \
                            --wait \
                            --timeout 5m

                        echo "===== CHECK DEPLOYMENT ROLLOUT ====="

                        kubectl rollout status deployment/freshmart \
                            -n freshmart \
                            --timeout=5m

                        echo "===== CHECK PODS ====="

                        kubectl get pods -n freshmart

                        echo "===== CHECK SERVICES ====="

                        kubectl get services -n freshmart
                    '''
                }
            }
        }
    }

    post {
        always {
            sh '''
                echo "===== PIPELINE FINISHED ====="

                docker logout ghcr.io || true
            '''
        }
    }
}
