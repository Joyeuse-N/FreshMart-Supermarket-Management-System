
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

        stage('Install and unit test') {
            steps {
                sh 'npm ci'
                sh 'npm run check'
                sh 'npm test'
            }
        }

        stage('Integration test') {
            steps {
                script {
                    def buildSlug = env.BUILD_TAG.toLowerCase()
                        .replaceAll(/[^a-z0-9_-]/, '-')

                    def shortSlug = buildSlug.length() > 45
                        ? buildSlug.substring(buildSlug.length() - 45)
                        : buildSlug

                    env.COMPOSE_PROJECT_NAME = "freshmart-ci-${shortSlug}"

                    def jobPortOffset =
                        (env.JOB_NAME.hashCode() & 0x7fffffff) % 1000

                    env.DB_FORWARD_PORT =
                        "${15432 + ((env.BUILD_NUMBER.toInteger() + jobPortOffset) % 1000)}"

                    env.JENKINS_CONTAINER = sh(
                        script: 'hostname',
                        returnStdout: true
                    ).trim()
                }

                // Verify database initialization file
                sh 'pwd && ls -ld db db/init.sql && git ls-files --error-unmatch db/init.sql'

                // Start PostgreSQL database
                sh 'docker compose -p "$COMPOSE_PROJECT_NAME" up -d --wait db'

                // Connect Jenkins to the temporary PostgreSQL network
                sh 'docker network connect "${COMPOSE_PROJECT_NAME}_default" "$JENKINS_CONTAINER"'

                // Run integration tests
                withEnv([
                    'TEST_DB_HOST=db',
                    'TEST_DB_PORT=5432'
                ]) {
                    sh 'npm run test:integration'
                }
            }

            post {
                always {
                    echo '===== DATABASE CONTAINER STATUS ====='
                    sh 'docker compose -p "$COMPOSE_PROJECT_NAME" ps -a || true'

                    echo '===== POSTGRESQL DATABASE LOGS ====='
                    sh 'docker compose -p "$COMPOSE_PROJECT_NAME" logs --no-color db || true'

                    echo '===== DISCONNECT JENKINS FROM TEST NETWORK ====='
                    sh 'docker network disconnect "${COMPOSE_PROJECT_NAME}_default" "$JENKINS_CONTAINER" || true'

                    echo '===== CLEANING UP TEST CONTAINERS ====='
                    sh 'docker compose -p "$COMPOSE_PROJECT_NAME" down || true'
                }
            }
        }

        stage('SAST') {
            steps {
                sh '''
                    WORKSPACE_RELATIVE="${WORKSPACE#/var/jenkins_home}"

                    docker run --rm \
                        -v jenkins_home_2_580_3:/jenkins_home:ro \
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

        stage('Build and publish image') {
            when {
                branch 'main'
            }

            steps {
                withCredentials([usernamePassword(
                    credentialsId: 'ghcr-credentials',
                    usernameVariable: 'REGISTRY_USER',
                    passwordVariable: 'REGISTRY_TOKEN'
                )]) {
                    sh 'echo "$REGISTRY_TOKEN" | docker login ghcr.io -u "$REGISTRY_USER" --password-stdin'

                    sh 'docker build -t "$IMAGE:$RELEASE_TAG" -t "$IMAGE:latest" .'

                    sh 'docker push "$IMAGE:$RELEASE_TAG"'
                    sh 'docker push "$IMAGE:latest"'
                }
            }
        }

        stage('Deploy') {
            when {
                branch 'main'
            }

            steps {
                withCredentials([file(
                    credentialsId: 'freshmart-kubeconfig',
                    variable: 'KUBECONFIG'
                )]) {
                    sh 'helm upgrade --install freshmart ./helm/freshmart --namespace freshmart --create-namespace --set image.repository="$IMAGE" --set image.tag="$RELEASE_TAG" --set database.existingSecret=freshmart-db --wait --timeout 180s'
                }
            }
        }
    }

    post {
        always {
            sh 'docker logout ghcr.io || true'
        }
    }
}
